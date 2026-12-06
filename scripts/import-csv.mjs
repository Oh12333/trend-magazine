#!/usr/bin/env node
// 수동 수집: 공식 명단을 CSV로 저장해 후보로 합친다.
// 헤더 예: 이름,분야,주 인증·수상,추가 인증·수상,근거 시점,확인일,공식 주소,메모,결격,연속
import { join } from 'node:path';
import { readFile } from 'node:fs/promises';
import { loadCatalog } from './lib/catalog.mjs';
import { parseCsvObjects } from './lib/csv.mjs';
import { readJson, writeJson, todayKST, parseArgs, slugifyId } from './lib/util.mjs';
import { findDuplicate } from './lib/normalize.mjs';
import { judge } from './lib/judgment.mjs';
import { normalizeRecency as normRecency } from './lib/collect-utils.mjs';

const ROOT = process.cwd();
const args = parseArgs();

async function main() {
  const file = args._[0] || args.file;
  if (!file) {
    console.error('사용법: node scripts/import-csv.mjs <파일.csv> [--category 기업] [--date 2026-12-06]');
    process.exit(1);
  }
  const today = args.date || todayKST();
  const catalog = await loadCatalog(join(ROOT, 'data/sources.json'));
  const { rows } = parseCsvObjects(await readFile(file, 'utf8'));
  const path = join(ROOT, 'data/candidates.json');
  const store = await readJson(path).catch(() => ({ schemaVersion: 1, candidates: [] }));
  const candidates = store.candidates || [];

  let added = 0; let merged = 0; let skipped = 0;
  for (const row of rows) {
    const name = (row['이름'] || row['name'] || '').trim();
    if (!name) { skipped += 1; continue; }
    const category = row['분야'] || args.category;
    if (!catalog.rotation.includes(category)) { console.error(`건너뜀(분야 없음): ${name}`); skipped += 1; continue; }
    const primarySource = catalog.sourceFor((row['주 인증·수상'] || '').trim());
    const extraSource = catalog.sourceFor((row['추가 인증·수상'] || '').trim());
    if (!primarySource) { console.error(`건너뜀(주 인증·수상을 sources.json 이름으로 적어 주세요): ${name}`); skipped += 1; continue; }
    const recency = normRecency(row['근거 시점']);
    const evidence = [{
      sourceId: primarySource.id,
      tier: primarySource.tier,
      type: primarySource.type,
      primary: true,
      status: recency === '만료·3년 넘음' ? 'expired' : 'valid',
      awardedAt: /^\d{4}-\d{2}-\d{2}$/.test(row['수상일'] || '') ? row['수상일'] : undefined,
      expiresAt: /^\d{4}-\d{2}-\d{2}$/.test(row['만료일'] || '') ? row['만료일'] : undefined,
      displayName: primarySource.name,
    }];
    if (extraSource) evidence.push({ sourceId: extraSource.id, tier: extraSource.tier, type: extraSource.type, primary: false, status: 'valid', displayName: extraSource.name });

    const existing = findDuplicate(name, candidates);
    const payload = {
      name,
      category,
      officialUrl: row['공식 주소'] || row['officialUrl'] || '',
      evidence,
      consecutive: /^y|예|true/i.test(row['연속'] || row['연속·최고'] || ''),
      ageRating: row['등급'] ? Number(String(row['등급']).replace(/[^0-9]/g, '')) || null : null,
      recentActivity: null,
      basicConditions: null,
      disqualified: /^y|예|true/i.test(row['결격'] || ''),
      disqualifyReason: row['결격 사유'] || '',
      timely: false,
      verifiedDate: row['확인일'] || today,
      memo: row['메모'] || `CSV 가져오기 ${today}`,
    };
    if (existing) {
      Object.assign(existing, { ...payload, id: existing.id });
      merged += 1;
    } else {
      candidates.push({ id: slugifyId(`${name}-${today}`), ...payload });
      added += 1;
    }
  }
  store.candidates = candidates;
  store.updatedAt = today;
  await writeJson(path, store);
  console.log(`가져오기 완료: 새 후보 ${added} · 갱신 ${merged} · 건너뜀 ${skipped}`);

  // 미리보기 판정
  for (const c of candidates.slice(-added)) {
    const { verdict, scoreReturn } = judge(c, catalog, { asOf: today });
    console.log(`- ${c.name}: ${verdict} (${scoreReturn.total}점)`);
  }
}

main().catch((err) => { console.error('[import] 실패:', err.message); process.exit(1); });
