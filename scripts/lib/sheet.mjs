// 후보 시트(CSV + 수식이 살아 있는 XLSX) 생성
import { deflateRawSync } from 'node:zlib';
import { judge } from './judgment.mjs';
import { toCsv } from './csv.mjs';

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

/** Store(무압축) 방식 ZIP. 엑셀·Numbers·구글시트 모두 읽는다. */
export function zipStore(files) {
  const { time, day } = dosDateTime();
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const [name, content] of files) {
    const nameBuf = Buffer.from(name, 'utf8');
    const data = Buffer.isBuffer(content) ? content : Buffer.from(content, 'utf8');
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(0, 8);
    local.writeUInt16LE(time, 10);
    local.writeUInt16LE(day, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    locals.push(local, nameBuf, data);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0, 8);
    central.writeUInt16LE(0, 10);
    central.writeUInt16LE(time, 12);
    central.writeUInt16LE(day, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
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
    const cached = typeof cell.value === 'number' ? `<v>${cell.value}</v>` : '';
    return `<c r="${ref}"${style ? ` s="${style}"` : ''}><f>${xmlEscape(cell.formula)}</f>${cached}</c>`;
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

/**
 * 후보 시트 XLSX. '후보' 시트는 점수·판정이 수식으로 살아 있고, '기준표' 시트를 참조한다.
 */
export function buildCandidatesXlsx(candidates, catalog, { asOf } = {}) {
  const dataRows = sheetRows(candidates, catalog, { asOf });
  const headers = COLUMNS.map((c) => c.header);
  const rows = [headers];

  dataRows.forEach((row, i) => {
    const r = i + 2;
    const values = COLUMNS.map((col) => row[col.key]);
    // 수식 열: 인증 점수(L), 최신성(M), 총점(N), 판정(O), 관문(P)
    const D = `D${r}`; const E = `E${r}`; const F = `F${r}`; const G = `G${r}`;
    const H = `H${r}`; const I = `I${r}`; const J = `J${r}`; const C = `C${r}`;
    const lookup = `기준표!$A$2:$E$300`;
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
    const cells = values.map((v, idx) => (formulaCells[idx] ? formulaCells[idx] : v));
    rows.push(cells);
  });

  // 안내 행
  rows.push([]);
  rows.push(['※ 입력 규칙', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '']);
  rows.push(['1) 주 인증·수상은 기준표 시트의 이름을 그대로 선택(붙여넣기)하세요.', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '']);
  rows.push(['2) 근거 시점: 유효 중(인증, 유효기간 확인) / 1년 이내·3년 이내(수상일 확인) / 기간 확인 필요 / 만료·3년 넘음', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '']);
  rows.push(['3) 판정 순서: 결격 → 15세 초과 → 유효 근거 없음 → 최근 활동 → 기본 조건 → 후보', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '']);
  rows.push(['4) 점수는 내부 순위용이며 게시물에는 절대 쓰지 않습니다.', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '']);

  const refSheet = [['인증·수상', '분야', '등급', '종류', '등급점수']];
  for (const src of catalog.sources) {
    refSheet.push([src.name, src.category.join('·'), Number(src.tier), src.type, catalog.tierPoints(src.tier)]);
  }

  const sheet1 = sheetXml({ rows, widths: COLUMNS.map((c) => c.width) });
  const sheet2 = sheetXml({ rows: refSheet, widths: [52, 18, 8, 8, 10] });

  const files = [
    ['[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
<Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`],
    ['_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`],
    ['xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheets><sheet name="후보" sheetId="1" r:id="rId1"/><sheet name="기준표" sheetId="2" r:id="rId2"/></sheets>
<calcPr calcId="191029" fullCalcOnLoad="1"/>
</workbook>`],
    ['xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>
<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`],
    ['xl/styles.xml', STYLES_XML],
    ['xl/worksheets/sheet1.xml', sheet1],
    ['xl/worksheets/sheet2.xml', sheet2],
  ];
  return zipStore(files);
}
