#!/usr/bin/env node
// 1차 온라인 스크리닝: 공식 URL 상태 + 페이지 메타데이터 + 결격 키워드 + 크로스 체크 링크
import { join } from 'node:path';
import { loadCatalog } from './lib/catalog.mjs';
import { fetchPage } from './lib/http.mjs';
import { extractTitle, extractMetaDescription, stripTags, findFlags } from './lib/html.mjs';
import { checkLinks } from './lib/links.mjs';
import { readJson, writeJson, writeText, todayKST, parseArgs } from './lib/util.mjs';

const ROOT = process.cwd();
const args = parseArgs();

async function main() {
  const today = args.date || todayKST();
  const catalog = await loadCatalog(join(ROOT, 'data/sources.json'));
  const path = join(ROOT, 'data/candidates.json');
  const store = await readJson(path).catch(() => ({ schemaVersion: 1, candidates: [] }));
  const all = store.candidates || [];
  const limit = Number(args.limit || all.length);
  const targets = all.slice(0, limit);

  const results = [];
  for (const c of targets) {
    const url = c.officialUrl || c.sourceUrl;
    const row = { id: c.id, name: c.name, category: c.category, url: url || '', status: 0, ok: false, title: '', flags: [], notes: [] };
    if (!url) {
      row.notes.push('공식 URL 없음 — 운영자가 채워야 함');
      row.links = checkLinks(c, { asOf: today });
      results.push(row);
      continue;
    }
    const res = await fetchPage(url, { timeoutMs: 15000 });
    row.status = res.status;
    row.ok = res.ok;
    row.finalUrl = res.finalUrl;
    row.title = extractTitle(res.text) || res.title;
    const meta = extractMetaDescription(res.text);
    const body = stripTags(res.text).slice(0, 60000);
    row.flags = findFlags(`${row.title}\n${meta}\n${body}`);
    if (!res.ok) row.notes.push(res.error || `HTTP ${res.status}`);
    row.links = checkLinks({ ...c, officialUrl: c.officialUrl || url }, { asOf: today });
    // 화면 플래그는 기록만 하고 자동 제외하지 않는다 (오탐 위험)
    c.screen = { checkedAt: today, status: res.status, title: row.title, flags: row.flags.map((f) => f.key) };
    results.push(row);
  }

  const flagged = results.filter((r) => r.flags.length);
  const report = { generatedAt: new Date().toISOString(), asOf: today, checked: results.length, flagged: flagged.length, results };

  if (!args['dry-run']) {
    await writeJson(path, { ...store, candidates: all, updatedAt: today });
    await writeJson(join(ROOT, 'data/screen-report.json'), report);
    await writeText(join(ROOT, 'data/screen-report.md'), renderMarkdown(report));
  }
  console.log(renderMarkdown(report));
}

function renderMarkdown(report) {
  const lines = [
    `# screen ${report.asOf}`,
    '',
    `- 확인한 후보: ${report.checked} · 키워드 플래그: ${report.flagged}`,
    '- 키워드 플래그는 자동 제외가 아니라 운영자 확인용입니다. 오탐이 흔합니다.',
    '',
    '| 후보 | 분야 | HTTP | 제목 | 플래그 |',
    '|---|---|---|---|---|',
    ...report.results.map((r) => `| ${r.name} | ${r.category} | ${r.ok ? r.status : (r.status || '실패')} | ${(r.title || '').replace(/\|/g, '/').slice(0, 50)} | ${r.flags.map((f) => `${f.label}(${f.hits.join(',')})`).join('; ')} |`),
  ];
  const withLinks = report.results.slice(0, 10);
  lines.push('', '## 후보별 확인 링크(앞 10곳)', '');
  for (const r of withLinks) {
    lines.push(`### ${r.name}`, ...r.links.filter((l) => l.url).map((l) => `- [${l.label}](${l.url})`), '');
  }
  return `${lines.join('\n')}\n`;
}

main().catch((err) => { console.error('[screen] 실패:', err.message); process.exit(1); });
