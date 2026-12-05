/**
 * 하루치 스냅샷(data/snapshots/YYYY-MM-DD.json).
 *
 * 같은 기사가 여러 3시간 구간에서 다시 보이면 windows 에 구간을 더합니다.
 * 중복 판정은 추적 파라미터를 뗀 URL(없으면 제목)의 해시(id)로 합니다.
 */
import { mkdir, readdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { itemKey } from './feed.mjs';
import { sortWindows, isValidWindow } from './time.mjs';

export function snapshotPath(root, date) {
  return path.join(root, 'data', 'snapshots', `${date}.json`);
}

export async function readSnapshot(root, date) {
  const file = snapshotPath(root, date);
  let text;
  try {
    text = await readFile(file, 'utf8');
  } catch {
    return null;
  }
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  if (!data || typeof data !== 'object' || !Array.isArray(data.items)) return null;
  return data;
}

async function writeFileAtomic(file, text) {
  await mkdir(path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  await writeFile(temp, text, 'utf8');
  await rename(temp, file);
}

export async function writeSnapshot(root, snapshot) {
  const file = snapshotPath(root, snapshot.date);
  await writeFileAtomic(file, `${JSON.stringify(snapshot, null, 2)}\n`);
  return file;
}

function compareItems(a, b) {
  const left = String(a.firstSeen || '');
  const right = String(b.firstSeen || '');
  if (left !== right) return left < right ? -1 : 1;
  return String(a.id).localeCompare(String(b.id));
}

/**
 * 이전 스냅샷 + 이번 구간 수집 결과 → 새 스냅샷
 * @returns {{snapshot:object, added:number, repeated:number}}
 */
export function mergeSnapshot(previous, { date, window, runAt, items, sourceStatus = [], maxItems = 1200 }) {
  const windowKey = isValidWindow(window) ? String(window) : '00';
  const base = previous && previous.date === date && Array.isArray(previous.items) ? previous : null;
  const map = new Map();
  for (const item of base?.items || []) {
    if (!item?.id) continue;
    map.set(item.id, {
      ...item,
      windows: sortWindows(item.windows || []),
    });
  }

  let added = 0;
  let repeated = 0;
  for (const item of items) {
    if (!item?.title) continue;
    const id = item.id || itemKey(item);
    const existing = map.get(id);
    if (existing) {
      const before = existing.windows.length;
      existing.windows = sortWindows([...existing.windows, windowKey]);
      existing.lastSeen = runAt;
      if (!existing.title && item.title) existing.title = item.title;
      if ((item.summary || '').length > (existing.summary || '').length) existing.summary = item.summary;
      if (!existing.publishedAt && item.publishedAt) existing.publishedAt = item.publishedAt;
      if (Number(item.weight) > Number(existing.weight || 0)) existing.weight = item.weight;
      if (existing.windows.length === before) repeated += 1;
      continue;
    }
    added += 1;
    map.set(id, {
      id,
      title: item.title,
      url: item.url || '',
      sourceId: item.sourceId || '',
      sourceName: item.sourceName || '',
      category: item.category || 'general',
      weight: Number(item.weight) || 1,
      publishedAt: item.publishedAt || null,
      summary: item.summary || '',
      windows: [windowKey],
      firstSeen: runAt,
      lastSeen: runAt,
    });
  }

  let nextItems = [...map.values()].sort(compareItems);
  if (nextItems.length > maxItems) {
    // 오래된 것부터 버리되, 여러 구간에서 반복된 기사는 남깁니다.
    nextItems = nextItems
      .slice()
      .sort((a, b) => {
        const windowDiff = (b.windows?.length || 0) - (a.windows?.length || 0);
        if (windowDiff !== 0) return windowDiff;
        return String(b.lastSeen || '') < String(a.lastSeen || '') ? -1 : 1;
      })
      .slice(0, maxItems)
      .sort(compareItems);
  }

  const statusMap = new Map();
  for (const status of [...(base?.sources ? Object.values(base.sources) : []), ...sourceStatus]) {
    if (!status?.sourceId) continue;
    const previousStatus = statusMap.get(status.sourceId);
    statusMap.set(status.sourceId, {
      ...(previousStatus || {}),
      ...status,
      fetchedAt: status.fetchedAt || previousStatus?.fetchedAt || runAt,
    });
  }

  const snapshot = {
    date,
    timezone: 'Asia/Seoul',
    generatedAt: new Date().toISOString(),
    windows: sortWindows([...(base?.windows || []), windowKey]),
    items: nextItems,
    sources: Object.fromEntries([...statusMap.entries()].sort(([a], [b]) => a.localeCompare(b))),
  };

  return { snapshot, added, repeated };
}

/** 오래된 스냅샷 파일 정리 (기본 90일) */
export async function pruneSnapshots(root, { keepDays = 90, today }) {
  const dir = path.join(root, 'data', 'snapshots');
  let names;
  try {
    names = await readdir(dir);
  } catch {
    return [];
  }
  const todayMs = new Date(`${today}T00:00:00+09:00`).getTime();
  const cutoff = todayMs - keepDays * 86_400_000;
  const removed = [];
  for (const name of names) {
    const match = /^(\d{4}-\d{2}-\d{2})\.json$/u.exec(name);
    if (!match) continue;
    const fileMs = new Date(`${match[1]}T00:00:00+09:00`).getTime();
    if (!Number.isFinite(fileMs) || fileMs >= cutoff) continue;
    try {
      await unlink(path.join(dir, name));
      removed.push(match[1]);
    } catch {
      // 지우지 못해도 수집은 계속합니다.
    }
  }
  return removed;
}

export function snapshotStats(snapshot) {
  const items = Array.isArray(snapshot?.items) ? snapshot.items : [];
  const sources = new Set(items.map((item) => item.sourceId).filter(Boolean));
  const windows = sortWindows(items.flatMap((item) => item.windows || []));
  return { items: items.length, sources: sources.size, windows: windows.length, windowList: windows };
}
