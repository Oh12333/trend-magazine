/**
 * 3시간 수집 실행 — CLI(scripts/collect.mjs)와 미리보기가 함께 씁니다.
 */
import path from 'node:path';
import { ConfigError, loadSite, loadSources, sourcePaths } from './config.mjs';
import { collectSources } from './feed.mjs';
import { mergeSnapshot, pruneSnapshots, readSnapshot, snapshotStats, writeSnapshot } from './snapshot.mjs';
import { kstDateString, kstIsoString, kstWindow } from './time.mjs';

export class CollectError extends Error {
  constructor(code, message) {
    super(message || code);
    this.name = 'CollectError';
    this.code = code;
  }
}

/**
 * @returns {Promise<{date:string, window:string, runAt:string, snapshot:object,
 *   results:Array, added:number, repeated:number, okCount:number, failCount:number,
 *   file:string, pruned:string[]}>}
 */
export async function collectSnapshot(options = {}) {
  const {
    root = process.cwd(),
    now = new Date(),
    fixtures = null,
    only = null,
    timeoutMs = 15000,
    fetchImpl = globalThis.fetch,
    log = () => {},
    prune = true,
  } = options;

  const projectRoot = path.resolve(root);
  const paths = sourcePaths(projectRoot, { sources: options.configPath, site: options.sitePath });
  const site = await loadSite(paths.site);
  const { sources, errors } = await loadSources(paths.sources);
  for (const error of errors) log(`  ! 설정: ${error}`);

  const enabled = sources.filter((source) => source.enabled);
  const selected = only ? enabled.filter((source) => only.includes(source.id)) : enabled;
  if (!selected.length) {
    throw new ConfigError(
      'no_enabled_sources',
      enabled.length
        ? '이번 구간에 수집할 소스가 없습니다 (only 목록 확인)'
        : '켜진 소스가 없습니다. config/news-sources.json 의 enabled 를 확인하세요.',
    );
  }

  const date = kstDateString(now);
  const window = kstWindow(now);
  const runAt = kstIsoString(now);
  log(`수집 ${date} ${window}시 구간 · 소스 ${selected.length}곳`);

  const { results, items, okCount, failCount } = await collectSources(selected, {
    fetchImpl,
    fixtures,
    timeoutMs,
    maxItems: site.maxItemsPerSource,
    retries: fixtures ? 0 : 1,
    log: (line) => log(line),
  });

  if (okCount === 0) {
    const reasons = results.map((result) => `${result.name}:${result.error}`).join(', ');
    throw new CollectError('all_sources_failed', `모든 소스가 실패했습니다 (${reasons})`);
  }

  const previous = await readSnapshot(projectRoot, date);
  const { snapshot, added, repeated } = mergeSnapshot(previous, {
    date,
    window,
    runAt,
    items,
    sourceStatus: results,
    maxItems: site.maxItemsPerSnapshot,
  });
  const file = await writeSnapshot(projectRoot, snapshot);

  let pruned = [];
  if (prune) pruned = await pruneSnapshots(projectRoot, { keepDays: site.retentionDays, today: date });

  const stats = snapshotStats(snapshot);
  log(
    `수집 완료 — 이번 구간 ${items.length}건 · 새 기사 ${added}건 · 누적 ${stats.items}건 / ${okCount}곳 성공${
      failCount ? ` · ${failCount}곳 실패` : ''
    }`,
  );

  return {
    date,
    window,
    runAt,
    snapshot,
    results,
    added,
    repeated,
    okCount,
    failCount,
    file,
    pruned,
    stats,
  };
}
