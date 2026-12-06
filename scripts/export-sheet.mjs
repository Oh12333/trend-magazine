#!/usr/bin/env node
// 후보 시트를 CSV와 XLSX로 내보낸다.
import { join } from 'node:path';
import { mkdir, writeFile } from 'node:fs/promises';
import { loadCatalog } from './lib/catalog.mjs';
import { sheetCsv, buildCandidatesXlsx } from './lib/sheet.mjs';
import { readJson, todayKST, parseArgs } from './lib/util.mjs';

const ROOT = process.cwd();
const args = parseArgs();

async function main() {
  const today = args.date || todayKST();
  const catalog = await loadCatalog(join(ROOT, 'data/sources.json'));
  const store = await readJson(join(ROOT, 'data/candidates.json')).catch(() => ({ candidates: [] }));
  const candidates = store.candidates || [];
  const csv = sheetCsv(candidates, catalog, { asOf: today });
  const csvPath = join(ROOT, 'data/candidates-sheet.csv');
  await writeFile(csvPath, csv, 'utf8');

  let xlsxPath = '';
  if (args.csv !== true) {
    xlsxPath = join(ROOT, args.out || 'data/candidates-sheet.xlsx');
    await mkdir(join(xlsxPath, '..'), { recursive: true });
    const buf = buildCandidatesXlsx(candidates, catalog, { asOf: today });
    await writeFile(xlsxPath, buf);
  }
  console.log(`내보냈습니다: ${csvPath}${xlsxPath ? `, ${xlsxPath}` : ''} (후보 ${candidates.length}곳${xlsxPath ? ', 탭 8개' : ''})`);
}

main().catch((err) => { console.error('[export-sheet] 실패:', err.message); process.exit(1); });
