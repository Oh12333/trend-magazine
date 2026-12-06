#!/usr/bin/env node
// 공식 출처에서 후보를 모은다. 실패해도 멈추지 않고 보고서에 남긴다.
import { join } from 'node:path';
import { loadCatalog } from './lib/catalog.mjs';
import { fetchPage } from './lib/http.mjs';
import { extractAnchors, extractCaptionItems, extractTitle } from './lib/html.mjs';
import { readJson, writeJson, writeText, todayKST, parseArgs, slugifyId } from './lib/util.mjs';
import { findDuplicate } from './lib/normalize.mjs';
import { dueNow, cleanLabel, selectCollectItems } from './lib/collect-utils.mjs';

const ROOT = process.cwd();
const args = parseArgs();

const EMPTY_WARNING = '수집 0건 — JS 렌더링 또는 구조 변경 의심';

async function main() {
  const today = args.date || todayKST();
  const catalog = await loadCatalog(join(ROOT, 'data/sources.json'));
  const candidatesPath = join(ROOT, 'data/candidates.json');
  const publishedPath = join(ROOT, 'data/published.json');
  const store = (await readJson(candidatesPath).catch(() => ({ schemaVersion: 1, candidates: [] })));
  const published = (await readJson(publishedPath).catch(() => ({ items: [] }))).items || [];
  const candidates = store.candidates || [];

  const only = args.source ? String(args.source).split(',').map((s) => s.trim()) : null;
  const targets = catalog.sources.filter((s) => (only ? only.includes(s.id) : dueNow(s, today)));
  const report = { generatedAt: new Date().toISOString(), asOf: today, sources: [], added: 0, merged: 0, skippedPublished: 0 };

  for (const source of targets) {
    const strategy = source.strategy || {};
    const entry = {
      id: source.id,
      name: source.name,
      schedule: source.schedule,
      strategy: strategy.kind || 'manual',
      url: strategy.listUrl || source.listUrl || source.url,
      ok: false,
      status: 0,
      found: 0,
      added: 0,
      merged: 0,
      skipped: 0,
      filtered: 0,
      warning: '',
      notes: [],
    };
    if (strategy.kind !== 'html-links') {
      entry.ok = null;
      entry.status = '수동';
      entry.notes.push(strategy.reason || '수동 수집 대상');
      report.sources.push(entry);
      continue;
    }
    const res = await fetchPage(entry.url, { timeoutMs: 18000 });
    entry.status = res.status;
    entry.ok = res.ok;
    if (!res.ok) {
      entry.notes.push(res.error || `HTTP ${res.status}`);
      report.sources.push(entry);
      continue;
    }
    const title = extractTitle(res.text);
    entry.pageTitle = title;
    const maxItems = Math.max(1, Math.min(Number(args.limit || strategy.maxItems || 30), 1000));
    // 캡션 상자형 목록은 이름(h4)과 설명(p)을 나눠 받는다
    const rawLinks = strategy.nameFrom === 'caption'
      ? extractCaptionItems(res.text, res.finalUrl, { pattern: strategy.linkPattern, maxItems: 3000 })
      : extractAnchors(res.text, res.finalUrl, { pattern: strategy.linkPattern, maxItems: 3000 });
    // 메뉴·바로가기·로그인·약관 링크를 먼저 걷어낸 뒤 상한을 적용한다.
    // 캡션 상자형은 구조에서 이름을 받으므로 '닷' 같은 한 글자 이름을 살린다.
    const { items, filtered } = selectCollectItems(rawLinks, {
      baseUrl: res.finalUrl,
      maxItems,
      minLabelLength: strategy.nameFrom === 'caption' ? 1 : 2,
    });
    entry.found = items.length;
    entry.filtered = filtered;
    if (filtered > 0) entry.notes.push(`메뉴·바로가기 링크 ${filtered}개 제외`);
    if (!items.length) {
      entry.warning = 'js_rendered_or_empty';
      entry.notes.push(EMPTY_WARNING);
    }

    for (const a of items) {
      const name = cleanLabel(a.name || a.label).replace(/\s*[-–]\s*$/, '').trim();
      if (!name) continue;
      const summary = cleanLabel(a.summary || '');
      if (findDuplicate(name, published, { url: a.href })) { entry.skipped += 1; report.skippedPublished += 1; continue; }
      const existing = findDuplicate(name, candidates, { url: a.href });
      if (existing) {
        const has = (existing.evidence || []).some((e) => e.sourceId === source.id);
        if (!has) {
          existing.evidence = [...(existing.evidence || []), {
            sourceId: source.id, tier: source.tier, type: source.type, primary: true, status: 'valid', note: `자동 수집 ${today}`,
          }];
          entry.merged += 1;
          report.merged += 1;
        } else entry.skipped += 1;
        continue;
      }
      candidates.push({
        id: slugifyId(`${name}-${today}`),
        name,
        category: args.category || source.category[0],
        officialUrl: '',
        sourceUrl: a.href,
        sourceId: source.id,
        summary,
        evidence: [{ sourceId: source.id, tier: source.tier, type: source.type, primary: true, status: 'valid', note: `자동 수집 ${today}` }],
        consecutive: false,
        ageRating: null,
        recentActivity: null,
        basicConditions: null,
        disqualified: false,
        timely: false,
        verifiedDate: '',
        memo: `자동 수집(${source.name}) — 공식 명단에서 실제 이름·유효기간 확인 필요`,
      });
      entry.added += 1;
      report.added += 1;
    }
    report.sources.push(entry);
  }

  if (!args['dry-run']) {
    store.candidates = candidates;
    store.updatedAt = today;
    await writeJson(candidatesPath, store);
    await writeJson(join(ROOT, 'data/collect-report.json'), report);
  }

  const lines = [
    `# collect ${today}`,
    '',
    `- 확인한 출처: ${report.sources.length}곳 · 새 후보: ${report.added} · 기존 후보에 근거 추가: ${report.merged} · 이미 소개한 대상 건너뜀: ${report.skippedPublished}`,
    `- 수집 0건 경고: ${report.sources.filter((s) => s.warning).length}곳`,
    '',
    '| 출처 | 방식 | 상태 | 찾음 | 추가 | 비고 |',
    '|---|---|---|---|---|---|',
    ...report.sources.map((s) => `| ${s.id} | ${s.strategy} | ${s.ok ? s.status : (s.ok === null ? '수동' : (s.status || '실패'))} | ${s.found} | ${s.added} | ${[s.warning ? `⚠ ${s.warning}` : '', ...s.notes].filter(Boolean).join(' ') || ''} |`),
  ];
  await writeText(join(ROOT, 'data/collect-report.md'), `${lines.join('\n')}\n`);
  console.log(lines.join('\n'));
  if (!args['dry-run'] && report.added === 0) {
    console.log('\n새 후보가 없습니다. 수동 수집 대상은 data/collect-report.md 의 안내를 참고하세요.');
  }
}

main().catch((err) => { console.error('[collect] 실패:', err.message); process.exit(1); });
