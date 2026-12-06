#!/usr/bin/env node
// 분기 재점검: 이미 소개한 대상의 인증 만료·공식 URL 상태·새 뉴스 링크
import { join } from 'node:path';
import { loadCatalog } from './lib/catalog.mjs';
import { checkUrls } from './lib/http.mjs';
import { checkLinks } from './lib/links.mjs';
import { yearsBetween, readJson, writeJson, writeText, todayKST, parseArgs, addDays } from './lib/util.mjs';

const ROOT = process.cwd();
const args = parseArgs();

async function main() {
  const today = args.date || todayKST();
  const catalog = await loadCatalog(join(ROOT, 'data/sources.json'));
  const publishedPath = join(ROOT, 'data/published.json');
  const store = await readJson(publishedPath).catch(() => ({ schemaVersion: 1, items: [] }));
  const items = store.items || [];

  const entries = items.filter((i) => i.officialUrl).map((i) => ({ id: i.slug || i.name, url: i.officialUrl }));
  const urlResults = await checkUrls(entries, { timeoutMs: 12000, gapMs: 500 });
  const urlById = new Map(urlResults.map((r) => [r.id, r]));

  const rows = [];
  for (const item of items) {
    const issues = [];
    for (const ev of item.evidence || []) {
      if (ev.type === '인증' || ev.expiresAt) {
        if (!ev.expiresAt) issues.push('인증 유효기간 미기록');
        else if (ev.expiresAt < today) issues.push(`인증 만료(${ev.expiresAt})`);
        else if (ev.expiresAt <= addDays(today, 90)) issues.push(`인증 만료 임박(${ev.expiresAt})`);
      }
      if (ev.type === '수상' && ev.awardedAt && yearsBetween(ev.awardedAt, today) > 3) {
        issues.push(`수상 3년 초과(${ev.awardedAt})`);
      }
    }
    const u = urlById.get(item.slug || item.name);
    if (u && (!u.ok || u.status >= 400)) issues.push(`공식 URL 응답 ${u.status || '실패'}`);
    rows.push({
      slug: item.slug || '',
      name: item.name,
      category: item.category,
      publishedAt: item.publishedAt,
      url: item.officialUrl,
      urlStatus: u ? u.status : null,
      issues,
      links: checkLinks(item, { asOf: today }),
    });
    if (!args['dry-run']) item.lastChecked = today;
  }

  const serious = rows.filter((r) => r.issues.length);
  const report = { generatedAt: new Date().toISOString(), asOf: today, total: rows.length, needingAttention: serious.length, rows };
  if (!args['dry-run']) {
    await writeJson(join(ROOT, 'data/published.json'), { ...store, items, updatedAt: today });
    await writeJson(join(ROOT, `data/recheck-${today}.json`), report);
    await writeText(join(ROOT, `data/recheck-${today}.md`), render(report));
  }
  console.log(render(report));
}

function render(report) {
  const lines = [
    `# 분기 재점검 ${report.asOf}`,
    '',
    `- 소개한 대상: ${report.total}곳 · 확인 필요: ${report.needingAttention}곳`,
    '',
    '| 대상 | 분야 | 게시일 | HTTP | 확인 필요 |',
    '|---|---|---|---|---|',
    ...report.rows.map((r) => `| ${r.name} | ${r.category} | ${r.publishedAt || ''} | ${r.urlStatus ?? '-'} | ${r.issues.join('; ') || '이상 없음'} |`),
    '',
    '## 새 뉴스·공시 확인 링크',
    '',
  ];
  for (const r of report.rows) {
    lines.push(`### ${r.name}`, ...r.links.filter((l) => l.url).map((l) => `- [${l.label}](${l.url})`), '');
  }
  lines.push('> 인증이 만료됐다면 게시물 하단에 "운영 기준에 따라 소개를 마쳤습니다" 문구로 내림 처리하고, data/published.json 의 status를 archived로 바꾼다.');
  return `${lines.join('\n')}\n`;
}

main().catch((err) => { console.error('[recheck] 실패:', err.message); process.exit(1); });
