#!/usr/bin/env node
/**
 * 분야별 1차 자동 조사 — 후보 한 분야만 골라 공식 페이지·뉴스·투명성 신호를 확인한다.
 *
 *   node scripts/investigate.mjs --category 단체 --limit 10
 *   node scripts/investigate.mjs --all --limit 30 --dry-run
 *
 * 결과는 후보의 `investigation` 객체에만 쌓이고, 사람이 채운 recentActivity·ageRating·
 * basicConditions 는 `--apply` 를 줄 때만 recentActivity 에 반영한다.
 */
import { join } from 'node:path';
import { readJson, writeJson, writeText, todayKST, parseArgs } from './lib/util.mjs';
import { fetchPage } from './lib/http.mjs';
import { extractTitle } from './lib/html.mjs';
import {
  CATEGORIES, cleanName, newsQuery, googleNewsUrl, naverNewsUrl,
  parseRssItems, parseNaverItems, splitByWindow, buildInvestigation,
  selectTargets, buildReport, renderReportMarkdown,
} from './lib/investigate.mjs';

const ROOT = process.cwd();
const DEFAULT_LIMIT = 30;
const NEWS_WINDOW_DAYS = Number(process.env.INVESTIGATE_WINDOW_DAYS || 90);
const OFFICIAL_TIMEOUT = 15000;
const NEWS_TIMEOUT = 20000;
const NEWS_GAP_MS = Number(process.env.INVESTIGATE_GAP_MS || 900);

function usage() {
  return [
    '사용법: node scripts/investigate.mjs --category <분야> [--limit N] [--dry-run] [--force]',
    '        node scripts/investigate.mjs --all [--limit N] [--dry-run] [--force]',
    '',
    `분야: ${CATEGORIES.join(', ')}`,
    '  --category  한 분야만 조사 (필수 또는 --all)',
    '  --limit     이번에 조사할 최대 후보 수 (기본 ' + DEFAULT_LIMIT + ')',
    '  --dry-run   파일을 쓰지 않고 결과만 화면에 보여 줌',
    '  --force     이미 조사한 후보도 다시 조사',
    '  --apply     조사에서 최근 활동 근거가 확인된 후보의 recentActivity 를 Y 로 반영(사람이 확인한 뒤 쓰는 옵션)',
    '  --include-samples  [샘플] 후보까지 포함',
  ].join('\n');
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchOfficial(url) {
  if (!url) return { url: '', ok: false, status: 0, error: '공식 URL 없음', text: '', title: '', contentType: '' };
  let res = await fetchPage(url, { timeoutMs: OFFICIAL_TIMEOUT });
  if (!res.ok && (res.status === 0 || res.status >= 500)) {
    await sleep(1500);
    res = await fetchPage(url, { timeoutMs: OFFICIAL_TIMEOUT });
  }
  return { ...res, title: extractTitle(res.text) || res.title || '' };
}

function naverCredentials() {
  const id = process.env.NAVER_CLIENT_ID;
  const secret = process.env.NAVER_CLIENT_SECRET;
  return id && secret ? { id, secret } : null;
}

async function fetchNews(name, { asOf }) {
  const query = newsQuery(name, { windowDays: NEWS_WINDOW_DAYS });
  const naver = naverCredentials();
  let items = [];
  let source = '';
  let error = '';

  if (naver) {
    try {
      const res = await fetch(naverNewsUrl(query), {
        signal: AbortSignal.timeout(NEWS_TIMEOUT),
        headers: {
          'X-Naver-Client-Id': naver.id,
          'X-Naver-Client-Secret': naver.secret,
          'user-agent': 'Mozilla/5.0 (compatible; shining-neighbor-auto)',
        },
      });
      if (res.ok) {
        items = parseNaverItems(await res.json());
        source = 'naver';
      } else {
        error = `네이버 뉴스 HTTP ${res.status}`;
      }
    } catch (err) {
      error = `네이버 뉴스 실패: ${err.message}`;
    }
  }

  if (!items.length) {
    try {
      const res = await fetch(googleNewsUrl(query), {
        signal: AbortSignal.timeout(NEWS_TIMEOUT),
        headers: {
          'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0 Safari/537.36',
          'accept-language': 'ko-KR,ko;q=0.9',
        },
      });
      if (res.ok) {
        items = parseRssItems(await res.text());
        source = 'google-news-rss';
        error = '';
      } else {
        error = [error, `구글 뉴스 HTTP ${res.status}`].filter(Boolean).join(' / ');
      }
    } catch (err) {
      error = [error, `구글 뉴스 실패: ${err.message}`].filter(Boolean).join(' / ');
    }
  }

  const { recent, older } = splitByWindow(items, { asOf, windowDays: NEWS_WINDOW_DAYS });
  return { query, source, recent, older, error };
}

async function main() {
  const args = parseArgs();
  const asOf = args.date || todayKST();
  const category = typeof args.category === 'string' ? args.category : '';
  const all = args.all === true;

  if (!category && !all) { console.error(usage()); process.exit(1); }
  if (category && !CATEGORIES.includes(category)) {
    console.error(`분야 이름이 올바르지 않습니다: ${category}\n${usage()}`);
    process.exit(1);
  }

  const path = join(ROOT, 'data/candidates.json');
  const store = await readJson(path);
  const all_ = store.candidates || [];
  const limit = args.limit === undefined || args.limit === true ? DEFAULT_LIMIT : Number(args.limit);
  if (!Number.isFinite(limit) || limit < 1) { console.error(`--limit 값이 올바르지 않습니다: ${args.limit}`); process.exit(1); }

  const scope = category ? all_.filter((c) => c.category === category) : all_;
  const targets = selectTargets(all_, {
    category: all ? undefined : category,
    limit,
    includeSamples: args['include-samples'] === true,
    force: args.force === true,
  });

  const remaining = scope.filter((c) => !String(c.name || '').startsWith('[샘플]')).length;
  console.log(`[investigate] ${category || '전체'} — 대상 ${targets.length}곳 (분야 전체 ${remaining}곳, 최근 ${NEWS_WINDOW_DAYS}일 기준)`);
  if (!targets.length) {
    console.log('[investigate] 조사할 후보가 없습니다. (이미 모두 조사됨 → --force 로 다시 조사)');
    return;
  }

  const urlCounts = new Map();
  for (const c of all_) {
    if (!c.officialUrl) continue;
    urlCounts.set(c.officialUrl, (urlCounts.get(c.officialUrl) || 0) + 1);
  }

  const officialCache = new Map();
  const results = [];
  const touched = [];

  for (const [i, c] of targets.entries()) {
    const label = `(${i + 1}/${targets.length}) ${c.name}`;
    const url = c.officialUrl || '';
    let official = officialCache.get(url);
    if (!official) {
      official = await fetchOfficial(url);
      if (url) officialCache.set(url, official);
    }
    const news = await fetchNews(c.name, { asOf });
    const investigation = buildInvestigation(c, {
      official, news, asOf, windowDays: NEWS_WINDOW_DAYS, sharedUrlCount: urlCounts.get(url) || 0,
    });

    console.log(`${label} → ${investigation.status} · 공식 ${investigation.official?.ok ? investigation.official.status : '실패'} · 뉴스 ${investigation.news.recentCount}건 · 위험 ${investigation.news.riskNewsCount}건`);
    results.push({
      id: c.id,
      name: c.name,
      category: c.category,
      officialUrl: url,
      ...investigation,
    });

    if (args['dry-run'] !== true) {
      c.investigation = investigation;
      if (args.apply === true && investigation.activityDraft === true) {
        c.recentActivity = true;
        c.activityNote = investigation.memo;
      }
      touched.push(c.id);
    }
    if (i < targets.length - 1) await sleep(NEWS_GAP_MS);
  }

  const report = buildReport({
    results,
    asOf,
    category: all ? '전체' : category,
    limit,
    windowDays: NEWS_WINDOW_DAYS,
  });

  if (args['dry-run'] === true) {
    console.log(renderReportMarkdown(report));
    console.log('[investigate] --dry-run — 파일을 쓰지 않았습니다.');
    return;
  }

  // 저장: 후보 파일은 조사한 항목만 바꾸고 나머지는 그대로 둔다.
  await writeJson(path, { ...store, candidates: all_, updatedAt: store.updatedAt || asOf });

  // 보고서는 분야별로 쌓는다(같은 후보 id 는 최신 결과로 교체).
  const reportPath = join(ROOT, 'data/investigate-report.json');
  const prev = await readJson(reportPath).catch(() => null);
  const merged = new Map((prev?.results || []).map((r) => [r.id, r]));
  for (const r of results) merged.set(r.id, r);
  const mergedResults = [...merged.values()];
  const runs = [...(prev?.runs || []), { at: asOf, category: all ? '전체' : category, investigated: results.length }].slice(-30);
  const mergedReport = {
    ...buildReport({ results: mergedResults, asOf, category: all ? '전체' : category, limit, windowDays: NEWS_WINDOW_DAYS }),
    totals: {
      investigated: mergedResults.length,
      clean: mergedResults.filter((r) => r.status === 'clean').length,
      promising: mergedResults.filter((r) => r.status === 'promising').length,
      flagged: mergedResults.filter((r) => r.status === 'flagged').length,
    },
    lastRun: { at: asOf, category: all ? '전체' : category, investigated: results.length, ids: touched },
    runs,
  };
  await writeJson(reportPath, mergedReport);

  const md = [
    renderReportMarkdown({ ...mergedReport, category: all ? '전체 누적' : `${category} 누적`, asOf }),
    '',
    '---',
    '',
    `## 누적 현황 (전체 ${mergedReport.totals.investigated}곳 조사됨)`,
    '',
    '| 분야 | 조사 | 정리됨 | 유망 | 확인 필요 |',
    '|---|---|---|---|---|',
    ...CATEGORIES.map((cat) => {
      const rows = mergedResults.filter((r) => r.category === cat);
      return `| ${cat} | ${rows.length} | ${rows.filter((r) => r.status === 'clean').length} | ${rows.filter((r) => r.status === 'promising').length} | ${rows.filter((r) => r.status === 'flagged').length} |`;
    }),
    '',
    '최근 실행: ' + runs.slice(-5).map((r) => `${r.at} ${r.category} ${r.investigated}곳`).join(' · '),
    '',
  ].join('\n');
  await writeText(join(ROOT, 'data/investigate-report.md'), md);

  console.log(`\n[investigate] 저장 완료 — data/candidates.json, data/investigate-report.{json,md}`);
  console.log(`정리됨 ${report.totals.clean} · 유망 ${report.totals.promising} · 확인 필요 ${report.totals.flagged}`);
}

main().catch((err) => { console.error('[investigate] 실패:', err.message); process.exit(1); });
