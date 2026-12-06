// 후보 시트(CSV + 수식이 살아 있는 XLSX) 생성
import { deflateRawSync } from 'node:zlib';
import { judge, rankCandidates } from './judgment.mjs';
import { toCsv } from './csv.mjs';
import { CATEGORIES } from './investigate.mjs';

export const COLUMNS = [
  { key: 'name', header: '이름', width: 24 },
  { key: 'category', header: '분야', width: 12 },
  { key: 'disqualified', header: '결격 해당(Y/N)', width: 14 },
  { key: 'primaryName', header: '주 인증·수상', width: 38 },
  { key: 'extraName', header: '추가 인증·수상', width: 32 },
  { key: 'consecutive', header: '연속·최고(Y/N)', width: 14 },
  { key: 'recency', header: '근거 시점', width: 18 },
  { key: 'ageOk', header: '15세 이하(Y/N)', width: 15 },
  { key: 'activityOk', header: '최근 3개월 활동(Y/N)', width: 20 },
  { key: 'basicOk', header: '기본 조건(Y/N)', width: 16 },
  { key: 'timely', header: '이번 주 시의성(Y/N)', width: 18 },
  { key: 'certScore', header: '인증 점수', width: 11 },
  { key: 'recencyScore', header: '최신성 점수', width: 11 },
  { key: 'total', header: '총점', width: 9 },
  { key: 'verdict', header: '판정', width: 22 },
  { key: 'gate', header: '관문 통과', width: 11 },
  { key: 'verifiedDate', header: '확인일', width: 12 },
  { key: 'sourceUrl', header: '출처', width: 46 },
  { key: 'memo', header: '메모', width: 40 },
  { key: 'summary', header: '한 줄 설명(수집)', width: 34 },
  { key: 'investigatedAt', header: '1차 조사일', width: 12 },
  { key: 'recentDraft', header: '최근 활동(초안)', width: 15 },
  { key: 'riskNewsCount', header: '위험 뉴스 건수', width: 14 },
  { key: 'transparency', header: '투명성 힌트', width: 26 },
  { key: 'investigateMemo', header: '조사 메모', width: 44 },
];

export const RECENCY_OPTIONS = ['유효 중', '1년 이내', '3년 이내', '기간 확인 필요', '만료·3년 넘음'];

function yn(v) { return v === true ? 'Y' : 'N'; }
function recencyLabel(score) {
  if (score.hasValidEvidence) {
    if (score.recencyScore === 30) return score.primary?.type === '인증' ? '유효 중' : '1년 이내';
    if (score.recencyScore === 15) return '3년 이내';
    return '기간 확인 필요'; // 근거는 있지만 유효기간·수상일이 확인되지 않음
  }
  return '만료·3년 넘음';
}

/** 판정·점수까지 계산된 행 */
export function sheetRows(candidates, catalog, { asOf }) {
  return candidates.map((c) => {
    const { verdict, scoreReturn: score } = judge(c, catalog, { asOf: asOf || c.asOf });
    const inv = c.investigation || null;
    const risk = inv?.news?.riskNewsCount;
    return {
      name: c.name,
      category: c.category,
      disqualified: yn(c.disqualified === true),
      primaryName: score.primary ? (catalog.sourceFor(score.primary.sourceId)?.name || score.primary.name || '') : '',
      extraName: score.extras.map((e) => catalog.sourceFor(e.sourceId)?.name || e.name || '').filter(Boolean).join(' / '),
      consecutive: yn(Boolean(c.consecutive)),
      recency: recencyLabel(score),
      ageOk: c.ageRating === null || c.ageRating === undefined ? '' : (Number(c.ageRating) <= 15 ? 'Y' : 'N'),
      activityOk: c.recentActivity === true ? 'Y' : (c.recentActivity === false ? 'N' : ''),
      basicOk: c.basicConditions === true ? 'Y' : (c.basicConditions === false ? 'N' : ''),
      timely: yn(Boolean(c.timely)),
      certScore: score.certScore,
      recencyScore: score.recencyScore,
      total: score.total,
      verdict,
      gate: verdict === '후보' ? '통과' : '미통과',
      verifiedDate: c.verifiedDate || '',
      sourceUrl: c.officialUrl || '',
      memo: c.memo || '',
      summary: c.summary || '',
      investigatedAt: inv?.investigatedAt || '',
      recentDraft: inv?.activityDraft === true ? 'Y' : '',
      riskNewsCount: typeof risk === 'number' ? risk : '',
      transparency: (inv?.transparencyHints || []).map((h) => h.word).join(', '),
      investigateMemo: inv?.memo || '',
    };
  });
}

export function sheetCsv(candidates, catalog, { asOf } = {}) {
  const rows = sheetRows(candidates, catalog, { asOf });
  return toCsv(COLUMNS.map((c) => c.header), rows.map((row) => COLUMNS.map((col) => row[col.key])));
}

// ---------- 최소 XLSX 작성기 (외부 의존성 없음) ----------
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function dosDateTime(date = new Date()) {
  const time = ((date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2)) & 0xffff;
  const day = (((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate()) & 0xffff;
  return { time, day };
}

/** ZIP(DEFLATE) — 외부 의존성 없이. 엑셀·Numbers·구글시트 모두 읽는다. */
export function zipStore(files) {
  const { time, day } = dosDateTime();
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const [name, content] of files) {
    const nameBuf = Buffer.from(name, 'utf8');
    const raw = Buffer.isBuffer(content) ? content : Buffer.from(content, 'utf8');
    const data = deflateRawSync(raw, { level: 9 });
    const crc = crc32(raw);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(8, 8); // deflate
    local.writeUInt16LE(time, 10);
    local.writeUInt16LE(day, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    locals.push(local, nameBuf, data);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt16LE(time, 12);
    central.writeUInt16LE(day, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, nameBuf);

    offset += local.length + nameBuf.length + data.length;
  }
  const centralBuf = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(0, 4);
  end.writeUInt16LE(0, 6);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(centralBuf.length, 12);
  end.writeUInt32LE(offset, 16);
  end.writeUInt16LE(0, 20);
  return Buffer.concat([...locals, centralBuf, end]);
}

function xmlEscape(s = '') {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
}

function colName(n) {
  let s = '';
  let x = n;
  while (x > 0) {
    const r = (x - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    x = Math.floor((x - 1) / 26);
  }
  return s;
}

function cellXml(ref, cell, style) {
  if (cell === null || cell === undefined) return '';
  if (typeof cell === 'object' && cell.formula) {
    const s = style ? ` s="${style}"` : '';
    if (typeof cell.value === 'number' && Number.isFinite(cell.value)) {
      return `<c r="${ref}"${s}><f>${xmlEscape(cell.formula)}</f><v>${cell.value}</v></c>`;
    }
    if (typeof cell.value === 'string' && cell.value) {
      // 문자열 결과 수식 — t="str" 로 캐시값을 넣어 두면 엑셀·Numbers·시트가 바로 보여 준다
      return `<c r="${ref}"${s} t="str"><f>${xmlEscape(cell.formula)}</f><v>${xmlEscape(cell.value)}</v></c>`;
    }
    return `<c r="${ref}"${s}><f>${xmlEscape(cell.formula)}</f></c>`;
  }
  if (typeof cell === 'number' && Number.isFinite(cell)) {
    return `<c r="${ref}"${style ? ` s="${style}"` : ''}><v>${cell}</v></c>`;
  }
  return `<c r="${ref}"${style ? ` s="${style}"` : ''} t="inlineStr"><is><t xml:space="preserve">${xmlEscape(cell)}</t></is></c>`;
}

function sheetXml({ rows, widths, freezeHeader = true }) {
  const cols = widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('');
  const body = rows.map((row, r) => {
    const cells = row.map((cell, c) => cellXml(`${colName(c + 1)}${r + 1}`, cell, r === 0 ? 1 : 0)).join('');
    return `<row r="${r + 1}">${cells}</row>`;
  }).join('');
  const pane = freezeHeader
    ? '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'
    : '';
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${pane}<cols>${cols}</cols><sheetData>${body}</sheetData></worksheet>`;
}

const STYLES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<fonts count="2"><font><sz val="10"/><name val="맑은 고딕"/></font><font><b/><sz val="10"/><name val="맑은 고딕"/></font></fonts>
<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>
<borders count="1"><border/></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

// ---------- 시트 조립 ----------

const NOTE_ROWS = [
  ['※ 입력 규칙'],
  ['1) 주 인증·수상은 「출처·기준표」 시트의 이름을 그대로 선택(붙여넣기)하세요.'],
  ['2) 근거 시점: 유효 중(인증, 유효기간 확인) / 1년 이내·3년 이내(수상일 확인) / 기간 확인 필요 / 만료·3년 넘음'],
  ['3) 판정 순서: 결격 → 15세 초과 → 유효 근거 없음 → 최근 활동 → 기본 조건 → 후보'],
  ['4) 점수는 내부 순위용이며 게시물에는 절대 쓰지 않습니다.'],
  ['5) 1차 조사일·최근 활동(초안)·위험 뉴스 건수·투명성 힌트·조사 메모는 `npm run investigate` 가 채운 참고값입니다. 사람이 확인하기 전에는 판정 근거로 쓰지 마세요.'],
];

/** 후보 한 줄을 시트 셀로 (수식 열 포함). r 은 엑셀 행 번호. */
function candidateRowCells(row, r) {
  const values = COLUMNS.map((col) => row[col.key]);
  const D = `D${r}`; const E = `E${r}`; const F = `F${r}`; const G = `G${r}`;
  const H = `H${r}`; const I = `I${r}`; const J = `J${r}`; const C = `C${r}`;
  const lookup = `'출처·기준표'!$A$2:$E$300`;
  const certFormula = `IF(OR(${D}="",${G}="만료·3년 넘음"),0,MIN(70,IFERROR(VLOOKUP(${D},${lookup},5,FALSE),0)+IF(${E}="",0,IFERROR(VLOOKUP(${E},${lookup},5,FALSE),0)/2)+IF(${F}="Y",10,0)))`;
  const recencyFormula = `IF(L${r}=0,0,IF(OR(${G}="유효 중",${G}="1년 이내"),30,IF(${G}="3년 이내",15,0)))`;
  const totalFormula = `L${r}+M${r}`;
  const verdictFormula = `IF(${C}="Y","제외(결격)",IF(${H}="N","제외(15세 초과)",IF(L${r}<=0,"보류(유효 근거 없음)",IF(${I}<>"Y","보류(최근 활동 확인)",IF(OR(${J}<>"Y",${H}=""),"보류(기본 조건 확인)","후보")))))`;
  const gateFormula = `IF(O${r}="후보","통과","미통과")`;

  const formulaCells = {
    11: { formula: certFormula, value: row.certScore },
    12: { formula: recencyFormula, value: row.recencyScore },
    13: { formula: totalFormula, value: row.total },
    14: { formula: verdictFormula, value: row.verdict },
    15: { formula: gateFormula, value: row.gate },
  };
  return values.map((v, idx) => (formulaCells[idx] ? formulaCells[idx] : v));
}

/** 후보 시트 하나의 행 목록 (헤더 + 데이터) */
export function candidateSheetRows(candidates, catalog, { asOf } = {}) {
  const dataRows = sheetRows(candidates, catalog, { asOf });
  const rows = [COLUMNS.map((c) => c.header)];
  dataRows.forEach((row, i) => rows.push(candidateRowCells(row, i + 2)));
  return rows;
}

/** 분야별 현황표 (전체 요약 시트) */
export function summarySheetRows(candidates, catalog, { asOf } = {}) {
  const judged = rankCandidates(candidates, catalog, { asOf });
  const isSample = (j) => String(j.candidate.name || '').startsWith('[샘플]');
  // 상위 후보 목록에서는 가상 샘플을 뺀다(집계 수치에는 포함).
  const byCategory = (cat) => judged.filter((j) => j.candidate.category === cat && !isSample(j));
  const hold = (list) => list.filter((j) => String(j.verdict).startsWith('보류')).length;
  const passes = (list) => list.filter((j) => j.verdict === '후보').length;

  const rows = [[
    '분야', '후보 수', '1차 조사', '조사: 위험 0건', '조사: 확인 필요', '판정 보류', '판정 후보', '최고 점수', '상위 후보(3곳, 샘플 제외)',
  ]];

  const totals = { total: 0, investigated: 0, zeroRisk: 0, needCheck: 0, hold: 0, pass: 0 };
  for (const cat of CATEGORIES) {
    const list = judged.filter((j) => j.candidate.category === cat);
    const items = list.map((j) => j.candidate).filter((c) => c.investigation);
    const zeroRisk = items.filter((c) => (c.investigation.news?.riskNewsCount || 0) === 0).length;
    const needCheck = items.length - zeroRisk;
    const ranked = byCategory(cat);
    const best = ranked[0]?.score?.total ?? 0;
    const top = ranked.slice(0, 3).map((j) => `${j.candidate.name} (${j.score?.total ?? 0})`).join(', ');
    rows.push([cat, list.length, items.length, zeroRisk, needCheck, hold(list), passes(list), list.length ? best : '', top]);
    totals.total += list.length;
    totals.investigated += items.length;
    totals.zeroRisk += zeroRisk;
    totals.needCheck += needCheck;
    totals.hold += hold(list);
    totals.pass += passes(list);
  }
  const bestAll = judged.filter((j) => !isSample(j))[0]?.score?.total ?? 0;
  rows.push(['합계', totals.total, totals.investigated, totals.zeroRisk, totals.needCheck, totals.hold, totals.pass, judged.length ? bestAll : '', `분야별 상위 3곳은 아래 표`]);

  rows.push([]);
  rows.push(['※ 조사 상태 뜻']);
  rows.push(['1) 1차 조사 = `npm run investigate --category <분야>` 로 공식 페이지·뉴스·투명성 신호를 자동 확인한 후보 수']);
  rows.push(['2) 조사: 위험 0건 = 결격 위험 키워드(사기·횡령·압수수색·폐업·고발 등)가 걸린 기사가 없는 후보']);
  rows.push(['3) 조사: 확인 필요 = 위험 키워드 기사가 있거나 공식 페이지 접속이 실패한 후보 — 사람이 원문 확인']);
  rows.push(['4) 판정 보류 = 시트 수식 판정이 「보류」인 후보 (근거·최근 활동·기본 조건 미확인)']);
  rows.push(['5) 조사에서 위험이 없어도 자동 제외·자동 후보는 없습니다. 판정은 사람이 합니다.']);
  rows.push(['6) [샘플] 은 가상 대상입니다. 집계 숫자에는 들어가지만 상위 후보 목록에서는 뺐습니다 — 운영 전 data/candidates.json 에서 지우세요.']);

  rows.push([]);
  rows.push(['분야별 상위 후보', '순위', '이름', '총점', '판정', '최근 활동(초안)', '위험 뉴스 건수']);
  for (const cat of CATEGORIES) {
    byCategory(cat).slice(0, 3).forEach((j, i) => {
      const inv = j.candidate.investigation;
      rows.push([
        cat,
        i + 1,
        j.candidate.name,
        j.score?.total ?? 0,
        j.verdict,
        inv?.activityDraft === true ? 'Y' : '미확인',
        typeof inv?.news?.riskNewsCount === 'number' ? inv.news.riskNewsCount : '',
      ]);
    });
  }

  return rows;
}

/**
 * 후보 시트 XLSX — 8개 탭.
 *   1 전체 요약 · 2 전체 후보 · 3~7 분야별 · 8 출처·기준표
 * 각 후보 시트는 점수·판정이 수식으로 살아 있고 「출처·기준표」를 참조한다.
 */
export function buildCandidatesXlsx(candidates, catalog, { asOf } = {}) {
  const sheets = [];

  sheets.push({
    name: '전체 요약',
    rows: summarySheetRows(candidates, catalog, { asOf }),
    widths: [16, 10, 10, 15, 15, 10, 10, 10, 70],
    freeze: false,
  });

  const allRows = candidateSheetRows(candidates, catalog, { asOf });
  for (const note of NOTE_ROWS) allRows.push(note);
  sheets.push({ name: '전체 후보', rows: allRows, widths: COLUMNS.map((c) => c.width) });

  for (const cat of CATEGORIES) {
    const list = candidates.filter((c) => c.category === cat);
    sheets.push({ name: cat, rows: candidateSheetRows(list, catalog, { asOf }), widths: COLUMNS.map((c) => c.width) });
  }

  const refRows = [['인증·수상', '분야', '등급', '종류', '등급점수']];
  for (const src of catalog.sources) {
    refRows.push([src.name, src.category.join('·'), Number(src.tier), src.type, catalog.tierPoints(src.tier)]);
  }
  refRows.push([]);
  refRows.push(['※ 등급점수는 내부 순위용입니다. 게시물에는 점수·등급 숫자를 쓰지 않습니다.']);
  sheets.push({ name: '출처·기준표', rows: refRows, widths: [52, 18, 8, 8, 10] });

  const total = sheets.length;
  const contentTypes = [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">',
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>',
    '<Default Extension="xml" ContentType="application/xml"/>',
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>',
    ...sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`),
    '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>',
    '</Types>',
  ].join('\n');

  const workbook = [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">',
    `<sheets>${sheets.map((s, i) => `<sheet name="${xmlEscape(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets>`,
    '<calcPr calcId="191029" fullCalcOnLoad="1"/>',
    '</workbook>',
  ].join('\n');

  const rels = [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">',
    ...sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`),
    `<Relationship Id="rId${total + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>`,
    '</Relationships>',
  ].join('\n');

  const files = [
    ['[Content_Types].xml', contentTypes],
    ['_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`],
    ['xl/workbook.xml', workbook],
    ['xl/_rels/workbook.xml.rels', rels],
    ['xl/styles.xml', STYLES_XML],
    ...sheets.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, sheetXml({ rows: s.rows, widths: s.widths, freezeHeader: s.freeze !== false })]),
  ];
  return zipStore(files);
}

export const SHEET_NAMES = ['전체 요약', '전체 후보', ...CATEGORIES, '출처·기준표'];
