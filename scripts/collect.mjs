#!/usr/bin/env node
/**
 * 3시간 수집 CLI.
 *
 *   node scripts/collect.mjs
 *   node scripts/collect.mjs --root=. --now=2026-12-05T12:05:00+09:00
 *   node scripts/collect.mjs --fixtures=tests/fixtures/feeds
 *
 * 종료 코드: 0 성공 / 1 모든 소스 실패 / 2 설정·인자 오류
 */
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { listArg, numberArg, parseArgs } from './lib/cli.mjs';
import { CollectError, collectSnapshot } from './lib/collector.mjs';
import { ConfigError } from './lib/config.mjs';

const USAGE = `사용법: node scripts/collect.mjs [옵션]
  --root=<폴더>        프로젝트 루트 (기본: 현재 폴더)
  --now=<ISO 시각>     수집 시각 지정 (기본: 지금)
  --config=<파일>      소스 설정 (기본: config/news-sources.json)
  --site=<파일>        사이트 설정 (기본: config/site.json)
  --fixtures=<폴더>    네트워크 대신 <id>.xml 파일을 읽습니다 (테스트·미리보기)
  --only=a,b           이번 구간에 볼 소스 id 만
  --timeout=<ms>       소스별 제한 시간 (기본 15000)
  --quiet              성공 로그 줄이기
`;

function log(line) {
  process.stdout.write(`${line}\n`);
}

async function loadFixtures(dir) {
  const files = await readdir(dir);
  const map = {};
  for (const file of files) {
    if (!file.endsWith('.xml')) continue;
    map[path.basename(file, '.xml')] = await readFile(path.join(dir, file), 'utf8');
  }
  return map;
}

async function main() {
  const args = parseArgs();
  if (args.help) {
    log(USAGE);
    return 0;
  }

  const root = path.resolve(args.root && args.root !== true ? String(args.root) : process.cwd());
  const now = args.now && args.now !== true ? new Date(String(args.now)) : new Date();
  if (Number.isNaN(now.getTime())) {
    process.stderr.write(`시각을 읽을 수 없습니다: ${args.now}\n`);
    return 2;
  }

  const fixtures = args.fixtures && args.fixtures !== true ? await loadFixtures(String(args.fixtures)) : null;
  const only = listArg(args.only);

  const result = await collectSnapshot({
    root,
    now,
    fixtures,
    only,
    configPath: args.config && args.config !== true ? String(args.config) : undefined,
    sitePath: args.site && args.site !== true ? String(args.site) : undefined,
    timeoutMs: numberArg(args.timeout, 15000),
    log: args.quiet ? () => {} : log,
  });

  log(`저장: ${path.relative(process.cwd(), result.file) || result.file}`);
  for (const status of result.results) {
    if (!status.ok) log(`  실패한 소스: ${status.name} (${status.error}${status.message ? `: ${status.message}` : ''})`);
  }
  return 0;
}

main()
  .then((code) => {
    process.exitCode = code;
  })
  .catch((error) => {
    if (error instanceof ConfigError) {
      process.stderr.write(`설정 오류: ${error.message}\n`);
      process.exitCode = 2;
      return;
    }
    if (error instanceof CollectError) {
      process.stderr.write(`수집 실패: ${error.message}\n`);
      process.exitCode = 1;
      return;
    }
    process.stderr.write(`예상하지 못한 오류: ${error?.stack || error}\n`);
    process.exitCode = 1;
  });
