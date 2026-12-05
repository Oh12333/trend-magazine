/**
 * 아침 발행 — 스냅샷을 순위로 바꾸고 docs/ 정적 사이트를 다시 씁니다.
 *
 *  docs/index.html          첫 화면 (가장 최근 호)
 *  docs/posts/<날짜>.html    그날의 호
 *  docs/archive.html        지난 호 목록
 *  docs/editions.json       목록을 만들기 위한 기록 (사람이 읽어도 됨)
 *  docs/.nojekyll           GitHub Pages 가 파일을 그대로 올리도록
 */
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { loadSite, sourcePaths } from './config.mjs';
import { buildEdition } from './edition.mjs';
import { renderArchivePage, renderEditionPage } from './render.mjs';
import { readSnapshot } from './snapshot.mjs';
import { isValidDateString } from './time.mjs';

export class PublishError extends Error {
  constructor(code, message) {
    super(message || code);
    this.name = 'PublishError';
    this.code = code;
  }
}

async function writeAtomic(file, text) {
  await mkdir(path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  await writeFile(temp, text, 'utf8');
  await rename(temp, file);
}

async function readEditions(file) {
  try {
    const data = JSON.parse(await readFile(file, 'utf8'));
    if (Array.isArray(data?.editions)) return data.editions.filter((entry) => isValidDateString(entry?.date));
  } catch {
    // 기록이 없거나 깨졌으면 새로 시작합니다.
  }
  return [];
}

function sortEditions(editions) {
  return [...editions].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)).slice(0, 400);
}

/**
 * @returns {Promise<{edition:object, files:string[], indexUpdated:boolean}>}
 */
export async function publishEdition(options = {}) {
  const { root = process.cwd(), date, now = new Date(), log = () => {} } = options;
  if (!isValidDateString(date)) {
    throw new PublishError('invalid_date', `날짜 형식이 잘못되었습니다: "${date ?? ''}" (YYYY-MM-DD)`);
  }

  const projectRoot = path.resolve(root);
  const paths = sourcePaths(projectRoot, { sources: options.configPath, site: options.sitePath });
  const site = await loadSite(paths.site);
  const snapshot = await readSnapshot(projectRoot, date);
  if (!snapshot) {
    throw new PublishError(
      'snapshot_missing',
      `data/snapshots/${date}.json 이 없습니다. 3시간 수집(collect)이 먼저 돌아야 합니다.`,
    );
  }

  const edition = buildEdition(snapshot, { maxStories: site.maxStories, cluster: site.cluster });
  edition.generatedAt = now.toISOString();
  edition.date = date;
  if (!edition.stories.length) {
    throw new PublishError('no_stories', `${date} 스냅샷에 발행할 기사가 없습니다.`);
  }

  const docs = path.join(projectRoot, 'docs');
  const editionsFile = path.join(docs, 'editions.json');
  const existing = await readEditions(editionsFile);
  const latestOther = existing
    .filter((entry) => entry.date !== date)
    .map((entry) => entry.date)
    .sort()
    .at(-1);
  const indexUpdated = !latestOther || date >= latestOther;

  const entry = {
    date,
    stories: edition.stories.length,
    items: edition.stats.items,
    sources: edition.stats.sources,
    windows: edition.stats.windows,
    generatedAt: edition.generatedAt,
  };
  const editions = sortEditions([entry, ...existing.filter((item) => item.date !== date)]);

  const files = [];
  const nojekyll = path.join(docs, '.nojekyll');
  await mkdir(path.join(docs, 'posts'), { recursive: true });
  await writeAtomic(nojekyll, '');

  const postFile = path.join(docs, 'posts', `${date}.html`);
  await writeAtomic(postFile, renderEditionPage({ edition, site, mode: 'post' }));
  files.push(postFile);

  const archiveFile = path.join(docs, 'archive.html');
  await writeAtomic(archiveFile, renderArchivePage({ editions, site, generatedAt: edition.generatedAt }));
  files.push(archiveFile);

  await writeAtomic(
    editionsFile,
    `${JSON.stringify({ generatedAt: edition.generatedAt, editions }, null, 2)}\n`,
  );
  files.push(editionsFile);

  if (indexUpdated) {
    const indexFile = path.join(docs, 'index.html');
    await writeAtomic(indexFile, renderEditionPage({ edition, site, mode: 'index' }));
    files.push(indexFile);
  }

  log(
    `발행 ${date} — 이야기 ${edition.stories.length}개 (기사 ${edition.stats.items}건, 매체 ${edition.stats.sources}곳)` +
      (indexUpdated ? '' : ' · 지난 호로 저장, 첫 화면은 최신 호 유지'),
  );

  return { edition, files, indexUpdated, editions };
}
