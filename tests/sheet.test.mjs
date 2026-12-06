import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCsv, parseCsvObjects, toCsv } from '../scripts/lib/csv.mjs';
import { loadCatalog } from '../scripts/lib/catalog.mjs';
import { sheetCsv, sheetRows, buildCandidatesXlsx, COLUMNS } from '../scripts/lib/sheet.mjs';

const catalog = await loadCatalog('data/sources.json');
const asOf = '2026-12-06';
const sample = [{
  name: '쉼표, 이름', category: '기업', verifiedDate: '2026-12-06', officialUrl: 'https://example.com',
  evidence: [{ sourceId: 'bcorp-kr', tier: 1, type: '인증', primary: true, status: 'valid', expiresAt: '2028-01-01' }],
  consecutive: false, ageRating: 15, recentActivity: true, basicConditions: true, disqualified: false,
  memo: '따옴표 "포함" 메모\n둘째 줄',
}];

test('CSV: BOM·헤더·따옴표·줄바꿈 처리', () => {
  const csv = toCsv(['이름', '메모'], [{ 이름: '가,나', 메모: '줄\n바꿈 "따옴표"' }]);
  assert.ok(csv.startsWith('\uFEFF'));
  const rows = parseCsv(csv);
  assert.deepEqual(rows[0], ['이름', '메모']);
  assert.deepEqual(rows[1], ['가,나', '줄\n바꿈 "따옴표"']);
});

test('CSV 객체 파싱', () => {
  const { headers, rows } = parseCsvObjects('\uFEFF이름,분야\n가,기업\n나,단체\n');
  assert.deepEqual(headers, ['이름', '분야']);
  assert.equal(rows.length, 2);
  assert.equal(rows[1]['분야'], '단체');
});

test('시트 행: 점수·판정·관문이 계산되어 있다', () => {
  const [row] = sheetRows(sample, catalog, { asOf });
  assert.equal(row.certScore, 50);
  assert.equal(row.recencyScore, 30);
  assert.equal(row.total, 80);
  assert.equal(row.verdict, '후보');
  assert.equal(row.gate, '통과');
  assert.equal(row.recency, '유효 중');
});

test('시트 CSV: 헤더 순서와 이스케이프', () => {
  const csv = sheetCsv(sample, catalog, { asOf });
  const rows = parseCsv(csv);
  assert.deepEqual(rows[0], COLUMNS.map((c) => c.header));
  assert.equal(rows[1][0], '쉼표, 이름');
  assert.equal(rows[1][2], 'N');
  assert.equal(rows[1][11], '50');
  assert.equal(rows[1][14], '후보');
});

test('XLSX: 유효한 ZIP 구조와 두 시트, 살아 있는 수식', () => {
  const buf = buildCandidatesXlsx(sample, catalog, { asOf });
  assert.equal(buf.subarray(0, 2).toString('latin1'), 'PK');
  const raw = buf.toString('utf8');
  assert.match(raw, /xl\/workbook\.xml/);
  assert.match(raw, /xl\/worksheets\/sheet1\.xml/);
  assert.match(raw, /xl\/worksheets\/sheet2\.xml/);
  assert.match(raw, /name="후보"/);
  assert.match(raw, /name="기준표"/);
  assert.match(raw, /VLOOKUP/);
  assert.match(raw, /만료·3년 넘음/);
  assert.match(raw, /IF\(O2=&quot;후보&quot;/);
  assert.match(raw, /fullCalcOnLoad="1"/);
});
