#!/usr/bin/env node
/**
 * 미리보기 만들기 — 예시 피드(tests/fixtures)로 실제 수집·집계 파이프라인을 돌린 뒤
 * 첫 화면 한 장을 `downloads/trend-magazine-preview.html` 로 저장합니다.
 *
 *   node scripts/preview.mjs
 *   node scripts/preview.mjs --out=../../downloads/trend-magazine-preview.html --keep
 */
import { copyFile, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from './lib/cli.mjs';
import { collectSnapshot } from './lib/collector.mjs';
import { loadSite } from './lib/config.mjs';
import { buildEdition } from './lib/edition.mjs';
import { renderEditionPage } from './lib/render.mjs';
import { readSnapshot } from './lib/snapshot.mjs';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = parseArgs();

function log(line) {
  process.stdout.write(`${line}\n`);
}

async function main() {
  const plan = JSON.parse(await readFile(path.join(projectRoot, 'tests', 'fixtures', 'windows.json'), 'utf8'));
  const feedDir = path.join(projectRoot, 'tests', 'fixtures', 'feeds');

  const fixtures = {};
  for (const file of await readdir(feedDir)) {
    if (!file.endsWith('.xml')) continue;
    fixtures[path.basename(file, '.xml')] = await readFile(path.join(feedDir, file), 'utf8');
  }

  const tempRoot = path.join(os.tmpdir(), `trend-magazine-preview-${process.pid}`);
  await rm(tempRoot, { recursive: true, force: true });
  await mkdir(path.join(tempRoot, 'config'), { recursive: true });
  await copyFile(
    path.join(projectRoot, 'config', 'news-sources.json'),
    path.join(tempRoot, 'config', 'news-sources.json'),
  );
  await copyFile(path.join(projectRoot, 'config', 'site.json'), path.join(tempRoot, 'config', 'site.json'));

  log(`예시 데이터로 ${plan.runs.length}개 구간을 수집합니다 (${plan.date})`);
  for (const run of plan.runs) {
    const now = new Date(`${plan.date}T${run.window}:00:00+09:00`);
    await collectSnapshot({
      root: tempRoot,
      now,
      fixtures,
      only: run.sources,
      prune: false,
      log: (line) => log(`  [${run.window}시] ${line.trim()}`),
    });
  }

  const snapshot = await readSnapshot(tempRoot, plan.date);
  const site = await loadSite(path.join(projectRoot, 'config', 'site.json'));
  const edition = buildEdition(snapshot, { maxStories: site.maxStories, cluster: site.cluster });
  edition.generatedAt = new Date().toISOString();
  edition.date = plan.date;

  const html = renderEditionPage({
    edition,
    site: { ...site, baseUrl: '' },
    mode: 'index',
    preview: true,
  });

  const out = path.resolve(
    args.out && args.out !== true
      ? String(args.out)
      : path.join(projectRoot, '..', '..', 'downloads', 'trend-magazine-preview.html'),
  );
  await mkdir(path.dirname(out), { recursive: true });
  await writeFile(out, html, 'utf8');

  log(
    `미리보기 저장: ${out}\n  이야기 ${edition.stories.length}개 · 기사 ${edition.stats.items}건 · 매체 ${edition.stats.sources}곳 · 시간대 ${edition.stats.windows}개 · ${Math.round(
      html.length / 1024,
    )}KB`,
  );
  log('  상위 5개:');
  for (const story of edition.stories.slice(0, 5)) {
    log(`    ${story.rank}. [${story.score.toFixed(1)}] ${story.headline.slice(0, 46)} (${story.sourceCount}곳/${story.windowCount}구간)`);
  }

  if (args.keep) log(`  임시 폴더 유지: ${tempRoot}`);
  else await rm(tempRoot, { recursive: true, force: true });
  return 0;
}

main()
  .then((code) => {
    process.exitCode = code;
  })
  .catch((error) => {
    process.stderr.write(`미리보기 실패: ${error?.stack || error}\n`);
    process.exitCode = 1;
  });
