import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCsv, parseCsvObjects, toCsv } from '../scripts/lib/csv.mjs';
import { loadCatalog } from '../scripts/lib/catalog.mjs';
import {
  sheetCsv, sheetRows, buildCandidatesXlsx, COLUMNS,
  candidateSheetRows, summarySheetRows, SHEET_NAMES,
} from '../scripts/lib/sheet.mjs';
import { unzipEntries } from './helpers/unzip.mjs';

const catalog = await loadCatalog('data/sources.json');
const asOf = '2026-12-06';
const sample = [{
  name: '쉼표, 이름', category: '기업', verifiedDate: '2026-12-06', officialUrl: 'https://example.com',
  evidence: [{ sourceId: 'bcorp-kr', tier: 1, type: '인증', primary: true, status: 'valid', expiresAt: '2028-01-01' }],
  consecutive: false, ageRating: 15, recentActivity: true, basicConditions: true, disqualified: false,
  memo: '따옴표 "포함" 메모\n둘째 줄',
}];

const mixed = [
  sample[0],
  { ...sample[0], name: '단체 하나', category: '단체', evidence: [{ sourceId: 'guidestar-star', tier: 1, type: '수상', primary: true, status: 'valid' }], ageRating: null, recentActivity: null, basicConditions: null },
];

const withInvestigation = [{
  ...sample[0],
  investigation: {
    investigatedAt: '2026-12-06',
    activityDraft: true,
    news: { recentCount: 4, riskNewsCount: 2, latestDate: '2026-12-04', riskSamples: [] },
    transparencyHints: [{ word: '공시', count: 2 }, { word: 'ESG', count: 1 }],
    status: 'flagged',
    memo: '위험 키워드 기사 2건 — 제목 직접 확인',
  },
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

test('시트 행: 자동 수집 근거(유효기간 없음)는 근거 시점이 \'기간 확인 필요\', 최신성 0', () => {
  const auto = [{
    name: '자동 수집 기업', category: '기업',
    evidence: [{ sourceId: 'bcorp-kr', tier: 1, type: '인증', primary: true, status: 'valid', note: '자동 수집 2026-12-06' }],
    consecutive: false, ageRating: null, recentActivity: null, basicConditions: null, disqualified: false,
  }];
  const [row] = sheetRows(auto, catalog, { asOf });
  assert.equal(row.certScore, 50);
  assert.equal(row.recencyScore, 0);
  assert.equal(row.total, 50);
  assert.equal(row.recency, '기간 확인 필요');

  const csv = sheetCsv(auto, catalog, { asOf });
  assert.match(csv, /기간 확인 필요/);
  assert.match(unzipEntries(buildCandidatesXlsx(auto, catalog, { asOf })).get('xl/worksheets/sheet2.xml'), /기간 확인 필요/);
});

test('시트 행: 수집한 한 줄 설명(summary)이 따로 보인다', () => {
  const [row] = sheetRows([{ ...sample[0], summary: '숲 조성 프로젝트 운영' }], catalog, { asOf });
  assert.equal(row.summary, '숲 조성 프로젝트 운영');
  const csv = sheetCsv([{ ...sample[0], summary: '숲 조성 프로젝트 운영' }], catalog, { asOf });
  const rows = parseCsv(csv);
  assert.equal(rows[0][19], '한 줄 설명(수집)');
  assert.equal(rows[1][19], '숲 조성 프로젝트 운영');
});

test('시트 행: 조사 결과가 새 열(1차 조사일·최근 활동(초안)·위험 뉴스 건수·투명성 힌트·조사 메모)로 들어간다', () => {
  const [row] = sheetRows(withInvestigation, catalog, { asOf });
  assert.equal(row.investigatedAt, '2026-12-06');
  assert.equal(row.recentDraft, 'Y');
  assert.equal(row.riskNewsCount, 2);
  assert.equal(row.transparency, '공시, ESG');
  assert.equal(row.investigateMemo, '위험 키워드 기사 2건 — 제목 직접 확인');
  const headers = COLUMNS.map((c) => c.header);
  assert.deepEqual(headers.slice(-5), ['1차 조사일', '최근 활동(초안)', '위험 뉴스 건수', '투명성 힌트', '조사 메모']);

  // 조사 전 후보는 빈 칸
  const [before] = sheetRows(sample, catalog, { asOf });
  assert.equal(before.investigatedAt, '');
  assert.equal(before.recentDraft, '');
  assert.equal(before.riskNewsCount, '');
  assert.equal(before.transparency, '');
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

test('시트 이름: 8개 탭 순서', () => {
  assert.deepEqual(SHEET_NAMES, ['전체 요약', '전체 후보', '기업', '단체', '사이트·앱', '방송·콘텐츠', '인물', '출처·기준표']);
});

test('전체 요약: 분야별 후보 수·조사 수·위험 0건·보류·후보·최고 점수', () => {
  const groups = [
    { ...sample[0], name: 'A', category: '기업' },
    { ...sample[0], name: 'B', category: '기업', evidence: [{ sourceId: 'bcorp-kr', tier: 2, type: '인증', primary: true, status: 'valid', expiresAt: '2028-01-01' }] },
    { ...sample[0], name: 'C', category: '단체', investigation: { news: { riskNewsCount: 0 }, activityDraft: true } },
  ];
  const rows = summarySheetRows(groups, catalog, { asOf });
  assert.equal(rows[0][0], '분야');
  const 기업 = rows.find((r) => r[0] === '기업');
  assert.equal(기업[1], 2, '후보 수');
  assert.equal(기업[2], 0, '1차 조사 수 (조사 안 한 분야)');
  assert.equal(기업[5], 0, '판정 보류');
  assert.equal(기업[6], 2, '판정 후보 (근거·활동·기본 조건 모두 확인된 샘플)');
  const 단체 = rows.find((r) => r[0] === '단체');
  assert.equal(단체[1], 1);
  assert.equal(단체[2], 1);
  assert.equal(단체[3], 1, '조사: 위험 0건');
  const 합계 = rows.find((r) => r[0] === '합계');
  assert.equal(합계[1], 3);
  assert.equal(합계[2], 1);
  assert.ok(rows.some((r) => r[0] === '분야별 상위 후보'), '분야별 상위 후보 표가 있다');
});

test('분야별 시트: 그 분야 후보만, 수식은 그대로 살아 있다', () => {
  const rows = candidateSheetRows(mixed.filter((c) => c.category === '기업'), catalog, { asOf });
  assert.deepEqual(rows[0], COLUMNS.map((c) => c.header));
  assert.equal(rows.length, 2);
  assert.equal(rows[1][0], '쉼표, 이름');
  assert.match(rows[1][11].formula, /VLOOKUP/);
  assert.match(rows[1][13].formula, /^L2\+M2$/);
  assert.match(rows[1][14].formula, /보류\(최근 활동 확인\)/);
});

test('XLSX: 8개 탭·유효한 ZIP·살아 있는 수식', () => {
  const buf = buildCandidatesXlsx(mixed, catalog, { asOf });
  assert.equal(buf.subarray(0, 2).toString('latin1'), 'PK');

  const entries = unzipEntries(buf);
  for (let i = 1; i <= 8; i += 1) {
    assert.ok(entries.has(`xl/worksheets/sheet${i}.xml`), `sheet${i}.xml 없음`);
  }
  assert.equal(entries.size, 8 + 5, '탭 8개 + 공통 5개');

  const wb = entries.get('xl/workbook.xml');
  for (const name of SHEET_NAMES) assert.ok(wb.includes(`name="${name}"`), `${name} 탭 없음`);
  assert.match(wb, /fullCalcOnLoad="1"/);

  const rels = entries.get('xl/_rels/workbook.xml.rels');
  for (let i = 1; i <= 8; i += 1) assert.match(rels, new RegExp(`Id="rId${i}"[^>]*worksheets/sheet${i}\\.xml`));

  const types = entries.get('[Content_Types].xml');
  for (let i = 1; i <= 8; i += 1) assert.match(types, new RegExp(`/xl/worksheets/sheet${i}\\.xml`));

  // 전체 후보 시트에 수식과 조사 열 헤더, 기준표 참조
  const all = entries.get('xl/worksheets/sheet2.xml');
  assert.match(all, /VLOOKUP/);
  assert.match(all, /출처·기준표/);
  assert.match(all, /1차 조사일/);
  assert.match(all, /위험 뉴스 건수/);
  assert.match(all, /IF\(O2=&quot;후보&quot;/);

  // 기업 시트에는 기업 후보만 들어간다
  const company = entries.get('xl/worksheets/sheet3.xml');
  assert.match(company, /쉼표, 이름/);
  assert.doesNotMatch(company, /단체 하나/);

  // 요약 시트에 분야별 행과 합계
  const summary = entries.get('xl/worksheets/sheet1.xml');
  assert.match(summary, /분야별 상위 후보/);
  assert.match(summary, /합계/);
  for (const cat of ['기업', '단체', '사이트·앱', '방송·콘텐츠', '인물']) assert.match(summary, new RegExp(cat));
});

test('XLSX: 판정 문자열 캐시값(t="str")까지 넣어 뷰어에서 바로 보인다', () => {
  const all = unzipEntries(buildCandidatesXlsx(sample, catalog, { asOf })).get('xl/worksheets/sheet2.xml');
  assert.match(all, /t="str"/);
  assert.match(all, />후보<\/v>/);
});
