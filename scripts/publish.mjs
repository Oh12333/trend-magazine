#!/usr/bin/env node
/**
 * 아침 발행 CLI.
 *
 *   node scripts/publish.mjs                 # 어제(KST) 호를 발행 (07:00 실행 기준)
 *   node scripts/publish.mjs --date=2026-12-05
 *   INPUT_DATE=2026-12-05 node scripts/publish.mjs   # 관리자 화면 workflow_dispatch 입력
 *
 * 종료 코드: 0 성공 / 1 스냅샷 없음·기사 없음 / 2 날짜·설정 오류
 */
import path from 'node:path';
import { parseArgs } from './lib/cli.mjs';
import { ConfigError } from './lib/config.mjs';
import { PublishError, publishEdition } from './lib/publisher.mjs';
import { resolvePublishDate } from './lib/time.mjs';

const USAGE = `사용법: node scripts/publish.mjs [옵션]
  --root=<폴더>        프로젝트 루트 (기본: 현재 폴더)
  --date=<YYYY-MM-DD>  발행할 날짜 (기본: 어제 KST)
  --config=<파일>      소스 설정 (기본: config/news-sources.json)
  --site=<파일>        사이트 설정 (기본: config/site.json)
  --now=<ISO 시각>     생성 시각 지정 (기본: 지금)
`;

function log(line) {
  process.stdout.write(`${line}\n`);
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

  const inputDate =
    (args.date && args.date !== true ? String(args.date) : '') ||
    (args['input-date'] && args['input-date'] !== true ? String(args['input-date']) : '') ||
    process.env.INPUT_DATE ||
    '';
  const resolved = resolvePublishDate(inputDate, now);
  if (!resolved.ok) {
    process.stderr.write(`날짜가 올바르지 않습니다: "${inputDate}" (YYYY-MM-DD)\n`);
    return 2;
  }

  const result = await publishEdition({
    root,
    date: resolved.date,
    now,
    configPath: args.config && args.config !== true ? String(args.config) : undefined,
    sitePath: args.site && args.site !== true ? String(args.site) : undefined,
    log,
  });

  for (const file of result.files) log(`  · ${path.relative(root, file)}`);
  if (!result.indexUpdated) log('  · 첫 화면(index.html)은 더 최신 호라 그대로 두었습니다');
  log(
    `발행일 ${resolved.date} (${resolved.source === 'input' ? '지정 날짜' : '어제 KST 기본값'}) · 이야기 ${
      result.edition.stories.length
    }개`,
  );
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
    if (error instanceof PublishError) {
      process.stderr.write(`발행 실패: ${error.message}\n`);
      process.exitCode = 1;
      return;
    }
    process.stderr.write(`예상하지 못한 오류: ${error?.stack || error}\n`);
    process.exitCode = 1;
  });
