// 분야별 1차 자동 조사 — 순수 함수 모음 (네트워크는 scripts/investigate.mjs 가 담당)
import { keywordHits, INNOCENT_COMPOUNDS, decodeEntities, stripTags, findFlags } from './html.mjs';
import { diffDays } from './util.mjs';
import { RESOLVE_SOURCE_LABEL as RESOLUTION_SOURCE_LABEL } from './resolve-url.mjs';

export const CATEGORIES = ['기업', '단체', '사이트·앱', '방송·콘텐츠', '인물'];

/** 결격 위험 뉴스 키워드 (계획서 3장의 온라인 확인 항목) */
export const RISK_KEYWORDS = [
  '사기', '횡령', '배임', '압수수색', '과징금', '뒷광고', '폐업', '파산',
  '성범죄', '폭행', '고발', '기소', '불법',
];

/** 투명성·공익 지표 (공식 페이지에서 찾으면 운영자가 볼 만한 신호) */
export const TRANSPARENCY_KEYWORDS = [
  '공시', '사업보고', '결산', '기부금', '투명성', 'ESG', '사회공헌', '지속가능',
];

/**
 * 결격 위험 키워드에서 흔한 오탐 낱말. html.mjs 의 INNOCENT_COMPOUNDS 를 그대로 쓰고,
 * 위험 키워드에만 해당하는 오탐(사기 진작 등)을 여기에 더한다.
 */
export const RISK_INNOCENT_COMPOUNDS = {
  ...INNOCENT_COMPOUNDS,
  '사기': [
    '사기 진작', '사기진작', '사기 충전', '사기충전', '사기 저하', '사기저하', '사기 높', '사기높',
    '사기 증진', '사기증진', '사기 고양', '사기고양', '사기 드높', '사기드높', '사기 넘치', '사기넘치',
    '사기 업', '사기업',
  ],
  '고발': ['고발전', '고발하다 못해'],
  '기소': [
    '경기소방', '경기소방재난본부', '경기소방학교', '초기소화', '초기소방', '조기소화',
    '자기소개', '자기소유', '전기소설', '전기소비', '전기소자', '후기소설', '동기소거',
  ],
};

const OFFICIAL_PREFIX = /^(재단법인|사단법인|사회복지법인|학교법인|의료법인|공익법인|주식회사|유한회사|유한책임회사|합자회사|합명회사|비영리법인|법인|㈜|\(주\)|\(유\)|\(사\)|\(재\)|\(학\))/;
const OFFICIAL_SUFFIX = /(㈜|\(주\))$/;

/**
 * 검색에 쓸 핵심 이름. 법인 격자·괄호 별칭·끝의 (주) 표기를 걷어낸다.
 * '<작품명>' 처럼 꺾쇠 안이 이름보다 길면 그 작품명을 쓴다(방송·콘텐츠).
 * '버거운이름' 처럼 남는 게 없으면 원래 이름을 돌려준다.
 */
export function cleanName(name = '') {
  const raw = String(name).trim();
  const angles = [...raw.matchAll(/[<〈]([^>〉]+)[>〉]/g)].map((m) => m[1].trim()).filter(Boolean);
  let s = raw
    .replace(/[<〈][^>〉]*[>〉]/g, ' ')
    .replace(/[[(（][^\]）)]*[\]）)]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  let prev;
  do { prev = s; s = s.replace(OFFICIAL_PREFIX, '').trim(); } while (s !== prev);
  s = s.replace(OFFICIAL_SUFFIX, '').trim();

  if (!s || s.length < 2) return angles[0] || raw;
  if (angles.length && angles[0].length >= s.length) return angles[0];
  return s;
}

/** 구글 뉴스 RSS 검색 쿼리. 이름은 따옴표로 묶어 정확 구문으로 찾고, 최근 구간으로 제한한다. */
export function newsQuery(name, { windowDays = 90 } = {}) {
  const core = cleanName(name).replace(/"/g, ' ').replace(/\s+/g, ' ').trim();
  const window = windowDays > 0 ? ` when:${Math.round(windowDays)}d` : '';
  return `"${core}"${window}`;
}

export function googleNewsUrl(query) {
  return `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=ko&gl=KR&ceid=KR:ko`;
}

export function naverNewsUrl(query) {
  return `https://openapi.naver.com/v1/search/news.json?query=${encodeURIComponent(query)}&display=100&sort=date`;
}

function textOf(xml = '') {
  return decodeEntities(
    String(xml)
      .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
      .replace(/<[^>]+>/g, ' '),
  ).replace(/\s+/g, ' ').trim();
}

/** RSS XML → 기사 목록 (제목·링크·발행일·출처) */
export function parseRssItems(xml = '') {
  const items = [];
  const re = /<item>([\s\S]*?)<\/item>/g;
  let m;
  while ((m = re.exec(xml))) {
    const block = m[1];
    const title = textOf((/<title>([\s\S]*?)<\/title>/.exec(block) || [])[1]);
    const link = (/(<link>([\s\S]*?)<\/link>)/.exec(block) || [])[2]?.trim() || '';
    const pubDate = (/(<pubDate>([\s\S]*?)<\/pubDate>)/.exec(block) || [])[2]?.trim() || '';
    const source = textOf((/<source[^>]*>([\s\S]*?)<\/source>/.exec(block) || [])[1]);
    const description = (/(<description>([\s\S]*?)<\/description>)/.exec(block) || [])[2]?.trim() || '';
    if (!title) continue;
    items.push({ title, link: decodeEntities(link), pubDate, date: isoDate(pubDate), source, description: textOf(description) });
  }
  return items;
}

/** 네이버 뉴스 API 응답 → 기사 목록 */
export function parseNaverItems(payload) {
  const list = Array.isArray(payload) ? payload : (payload?.items || []);
  const out = [];
  for (const it of list) {
    const title = textOf(it.title || '');
    if (!title) continue;
    out.push({
      title,
      link: it.originallink || it.link || '',
      pubDate: it.pubDate || '',
      date: isoDate(it.pubDate || ''),
      source: '',
      description: textOf(it.description || ''),
    });
  }
  return out;
}

/** 'Mon, 16 Nov 2026 08:00:00 GMT' / '2026-11-16' → 'YYYY-MM-DD' */
export function isoDate(value = '') {
  const s = String(value).trim();
  if (!s) return '';
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
}

/** 기사 목록을 최근 구간과 그 이전으로 나눈다. */
export function splitByWindow(items, { asOf, windowDays = 90 } = {}) {
  const recent = [];
  const older = [];
  for (const it of items) {
    if (!it.date) { recent.push(it); continue; } // 날짜가 없으면 구글의 when 필터를 믿는다
    if (diffDays(it.date, asOf) <= windowDays && diffDays(it.date, asOf) >= -1) recent.push(it);
    else older.push(it);
  }
  return { recent, older };
}

/** 위험 키워드 하나의 실제 적중 수 — 다른 낱말에 덮인 곳은 세지 않는다 */
export function riskHits(word, text) {
  return keywordHits(word, text, RISK_INNOCENT_COMPOUNDS);
}

/**
 * 기사 묶음에서 위험 뉴스를 센다.
 * @returns {{riskNewsCount:number, riskKeywords:Record<string,number>, samples:Array}}
 */
export function scanRiskNews(items = []) {
  const samples = [];
  const keywords = {};
  let riskNewsCount = 0;
  for (const it of items) {
    const haystack = `${it.title}\n${it.description || ''}`;
    const hits = RISK_KEYWORDS.filter((w) => riskHits(w, haystack) > 0);
    if (!hits.length) continue;
    riskNewsCount += 1;
    for (const w of hits) keywords[w] = (keywords[w] || 0) + 1;
    if (samples.length < 5) {
      samples.push({
        title: it.title,
        link: it.link || '',
        date: it.date || '',
        source: it.source || '',
        keywords: hits,
      });
    }
  }
  return { riskNewsCount, riskKeywords: keywords, samples };
}

/** 본문에서 연도 표기(2026 등)를 찾는다. */
export function yearSignals(text = '', { years = [] } = {}) {
  const found = [];
  for (const y of years) {
    const re = new RegExp(`(?<!\\d)${y}(?!\\d)`, 'g');
    const n = (String(text).match(re) || []).length;
    if (n > 0) found.push({ year: y, count: n });
  }
  return found;
}

/** 본문에서 날짜 표기(2026-11-28 / 2026.11.28 / 2026년 11월)를 찾아 최신순으로 돌려준다. */
export function dateSignals(text = '') {
  const src = String(text);
  const out = new Set();
  for (const m of src.matchAll(/(20\d{2})\s*[.\-/년]\s*(\d{1,2})\s*[.\-/월]\s*(\d{1,2})/g)) {
    out.add(`${m[1]}-${String(m[2]).padStart(2, '0')}-${String(m[3]).padStart(2, '0')}`);
  }
  for (const m of src.matchAll(/(20\d{2})\s*년\s*(\d{1,2})\s*월/g)) {
    out.add(`${m[1]}-${String(m[2]).padStart(2, '0')}`);
  }
  return [...out].filter((d) => /^\d{4}-\d{2}(-\d{2})?$/.test(d)).sort().reverse();
}

/** HTML 에서 RSS/Atom 피드 주소를 찾는다. */
export function extractFeedLinks(html = '') {
  const out = new Set();
  for (const m of String(html).matchAll(/<link\b[^>]*>/gi)) {
    const tag = m[0];
    if (!/application\/(rss|atom)\+xml/i.test(tag)) continue;
    const href = /href\s*=\s*["']([^"']+)["']/i.exec(tag);
    if (href) out.add(decodeEntities(href[1]));
  }
  return [...out];
}

/** 공식 페이지에서 투명성 지표가 나온 낱말과 횟수 */
export function transparencyHints(html = '') {
  const text = stripTags(html);
  const hits = [];
  for (const word of TRANSPARENCY_KEYWORDS) {
    const n = keywordHits(word, text);
    if (n > 0) hits.push({ word, count: n });
  }
  return hits;
}

/** 종교·정치 의심 표시(참고용, 자동 제외 아님) */
export function hintFlags(text = '') {
  return findFlags(text).filter((f) => f.key === 'religion' || f.key === 'politics');
}

/**
 * 후보 1곳의 조사 결과를 만든다. 사람이 확인한 필드는 건드리지 않는다.
 * @param {object} candidate
 * @param {object} evidence {official, news, asOf, windowDays}
 */
export function buildInvestigation(candidate, { official, news, asOf, windowDays = 90, sharedUrlCount = 0, resolution = null } = {}) {
  const officialOk = Boolean(official && official.ok && /html|xml|text/i.test(official.contentType || 'html'));
  const html = officialOk ? (official.text || '') : '';
  const body = html ? stripTags(html).slice(0, 80000) : '';
  const thin = officialOk && body.length < 200;
  const years = yearSignals(body, { years: [2026, 2025, 2024] });
  const dates = dateSignals(body).slice(0, 5);
  const feeds = html ? extractFeedLinks(html) : [];
  const hints = html ? transparencyHints(html) : [];
  const flags = html ? hintFlags(`${official?.title || ''}\n${body}`) : [];

  const recent = news?.recent || [];
  const older = news?.older || [];
  const latest = recent.map((i) => i.date).filter(Boolean).sort().reverse()[0] || older.map((i) => i.date).filter(Boolean).sort().reverse()[0] || '';
  const risk = scanRiskNews(recent);

  // 최근 활동 초안: 근거가 있을 때만 true. 근거가 없으면 false 로 단정하지 않고 null(미확인)로 둔다.
  const reasons = [];
  if (recent.length > 0) reasons.push(`최근 ${windowDays}일 뉴스 ${recent.length}건(최신 ${latest || '날짜 미상'})`);
  const currentYear = years.find((y) => y.year === new Date(`${asOf}T00:00:00Z`).getUTCFullYear());
  if (currentYear) reasons.push(`공식 페이지에 ${currentYear.year} 표기 ${currentYear.count}회`);
  const latestDate = dates.find((d) => /^\d{4}-\d{2}-\d{2}$/.test(d));
  if (latestDate && diffDays(latestDate, asOf) <= windowDays) reasons.push(`공식 페이지 날짜 표기 ${latestDate}`);
  const activityDraft = reasons.length ? true : null;

  const status = risk.riskNewsCount > 0
    ? 'flagged'
    : (official && official.ok === false)
      ? 'flagged'
      : activityDraft === true ? 'clean' : 'promising';

  const memoBits = [];
  if (official && official.ok === false) memoBits.push(`공식 URL 확인 실패(${official.error || `HTTP ${official.status}`}) — 사람이 직접 확인`);
  else if (officialOk) memoBits.push(`공식 페이지 HTTP ${official.status}${official.title ? ` 「${String(official.title).slice(0, 60)}」` : ''}`);
  if (thin) memoBits.push('공식 페이지 본문이 거의 비어 있음(JS 렌더링) — 개별 사이트는 사람이 확인');
  if (resolution?.url) {
    memoBits.push(`공식 주소 자동 해석(${RESOLUTION_SOURCE_LABEL[resolution.source] || resolution.source})로 찾음: ${resolution.from ? `${resolution.from} → ` : ''}${resolution.url}`);
  } else if (resolution?.attempted) {
    memoBits.push(`공식 주소 자동 해석 실패: ${resolution.error || '이유 미상'}`);
  }
  if (sharedUrlCount > 1) memoBits.push(`공식 주소가 후보 ${sharedUrlCount}곳이 함께 쓰는 목록 페이지 — 개별 기관·기업 사이트는 직접 확인`);
  if (news?.error) memoBits.push(`뉴스 조회 실패: ${news.error}`);
  if (risk.riskNewsCount > 0) memoBits.push(`위험 키워드 기사 ${risk.riskNewsCount}건 — 제목 직접 확인`);
  if (recent.length >= 90) memoBits.push(`뉴스 ${recent.length}건(검색 상한) — 이름이 일반 명사면 무관 기사가 섞일 수 있음`);
  if (recent.length === 0) memoBits.push(`최근 ${windowDays}일 뉴스 0건 — 다른 채널(SNS·공지) 확인`);
  if (hints.length) memoBits.push(`투명성 표기: ${hints.map((h) => h.word).join(', ')}`);
  if (flags.length) memoBits.push(`참고 표시: ${flags.map((f) => f.label).join(', ')}`);

  return {
    investigatedAt: asOf,
    category: candidate.category,
    official: official
      ? {
        url: official.url || candidate.officialUrl || '',
        finalUrl: official.finalUrl || official.url || '',
        status: official.status || 0,
        ok: Boolean(official.ok),
        title: official.title || '',
        error: official.error || '',
        thin,
        sharedBy: sharedUrlCount || 0,
        elapsedMs: official.elapsedMs || 0,
      }
      : null,
    activityDraft,
    activityBasis: reasons,
    news: {
      query: news?.query || '',
      source: news?.source || '',
      windowDays,
      recentCount: recent.length,
      olderCount: older.length,
      latestDate: latest,
      riskNewsCount: risk.riskNewsCount,
      riskKeywords: risk.riskKeywords,
      riskSamples: risk.samples,
      error: news?.error || '',
    },
    transparencyHints: hints,
    feeds,
    yearSignals: years,
    dateSignals: dates,
    hintFlags: flags,
    status,
    memo: memoBits.join(' · '),
  };
}

/** 분야 안에서 조사할 대상을 고른다. 아직 조사하지 않은 후보를 먼저 둔다. */
export function selectTargets(candidates, { category, limit, includeSamples = false, force = false } = {}) {
  const inCategory = candidates.filter((c) => (category ? c.category === category : true))
    .filter((c) => includeSamples || !String(c.name || '').startsWith('[샘플]'));
  const pending = inCategory.filter((c) => force || !c.investigation);
  const done = inCategory.filter((c) => !force && c.investigation);
  const ordered = [...pending, ...done];
  const n = Number(limit);
  return Number.isFinite(n) && n > 0 ? ordered.slice(0, n) : ordered;
}

/** 분야별 집계 */
export function categorySummary(candidates) {
  return CATEGORIES.map((category) => {
    const list = candidates.filter((c) => c.category === category);
    const investigated = list.filter((c) => c.investigation);
    const zeroRisk = investigated.filter((c) => (c.investigation.news?.riskNewsCount || 0) === 0);
    return { category, total: list.length, investigated: investigated.length, zeroRisk: zeroRisk.length };
  });
}

/** 보고서 본문 */
export function buildReport({ results, asOf, category, limit, totals, windowDays = 90, urlResolution = null }) {
  const clean = results.filter((r) => r.status === 'clean');
  const promising = results.filter((r) => r.status === 'promising');
  const flagged = results.filter((r) => r.status === 'flagged');
  return {
    generatedAt: new Date().toISOString(),
    asOf,
    category: category || '전체',
    limit: limit ?? null,
    windowDays,
    totals: {
      investigated: results.length,
      clean: clean.length,
      promising: promising.length,
      flagged: flagged.length,
      ...totals,
    },
    urlResolution: urlResolution || null,
    clean: clean.map((r) => r.id),
    promising: promising.map((r) => r.id),
    flagged: flagged.map((r) => r.id),
    results,
  };
}

function mdCell(v) {
  return String(v ?? '').replace(/\|/g, '/').replace(/\s+/g, ' ').trim();
}

/** 보고서 머리의 공식 주소 해석 요약 한 줄 */
function resolutionLine(summary) {
  if (!summary) return [];
  const bySource = Object.entries(summary.bySource || {})
    .filter(([, n]) => n > 0)
    .map(([k, n]) => `${RESOLUTION_SOURCE_LABEL[k] || k} ${n}`)
    .join(' · ');
  const head = summary.resolved > 0 ? `새로 찾음 **${summary.resolved}곳**${bySource ? ` (${bySource})` : ''}` : '새로 찾은 곳 없음';
  return [`- 공식 주소 자동 해석: ${head} · 시도 ${summary.attempted} · 실패 ${summary.failed} · 건너뜀 ${summary.skipped}`];
}

export function renderReportMarkdown(report) {
  const { totals, results } = report;
  const lines = [
    `# 1차 자동 조사 — ${report.category} (${report.asOf})`,
    '',
    `- 조사한 후보: **${totals.investigated}곳** · 정리됨 ${totals.clean} · 유망 ${totals.promising} · 확인 필요 ${totals.flagged}`,
    `- 뉴스 조회 구간: 최근 ${report.windowDays}일 (Google 뉴스 RSS${results.some((r) => r.news?.source === 'naver') ? '·네이버 뉴스 API' : ''})`,
    ...resolutionLine(report.urlResolution),
    '- 이 보고서는 **1차 초안**입니다. 위험 키워드 적중과 "최근 활동"은 사람이 원문을 열어 확인해야 합니다.',
    '- 자동 조사는 `recentActivity`·`ageRating`·`basicConditions` 를 덮어쓰지 않습니다(`--apply` 로만 반영).',
    '',
  ];

  const byStatus = [
    ['정리됨 (위험 0건 + 최근 활동 근거 있음)', 'clean'],
    ['유망 (위험 0건, 최근 활동 근거 없음)', 'promising'],
    ['확인 필요 (위험 뉴스 또는 공식 페이지 실패)', 'flagged'],
  ];
  for (const [label, key] of byStatus) {
    const rows = results.filter((r) => r.status === key);
    if (!rows.length) continue;
    lines.push(`## ${label} — ${rows.length}곳`, '');
    lines.push('| 후보 | 분야 | 공식 페이지 | 최근 뉴스 | 위험 뉴스 | 최근 활동(초안) | 메모 |');
    lines.push('|---|---|---|---|---|---|---|');
    for (const r of rows) {
      lines.push(`| ${mdCell(r.name)} | ${mdCell(r.category)} | ${r.official?.ok ? `HTTP ${r.official.status}` : (r.official ? `실패(${r.official.error || r.official.status})` : '-')} | ${r.news?.recentCount ?? 0} | ${r.news?.riskNewsCount ?? 0} | ${r.activityDraft === true ? 'Y' : '미확인'} | ${mdCell(r.memo)} |`);
    }
    lines.push('');
  }

  const risk = results.filter((r) => (r.news?.riskSamples || []).length);
  if (risk.length) {
    lines.push('## 위험 키워드가 걸린 기사', '');
    for (const r of risk) {
      lines.push(`### ${r.name}`, '');
      for (const s of r.news.riskSamples) {
        lines.push(`- ${s.date || '날짜 미상'} · ${s.keywords.join('/')} · [${s.title.slice(0, 110)}](${s.link || '#'})${s.source ? ` — ${s.source}` : ''}`);
      }
      lines.push('');
    }
  }

  const noNews = results.filter((r) => (r.news?.recentCount || 0) === 0 && !(r.news?.riskSamples || []).length);
  if (noNews.length) {
    lines.push(`## 최근 ${report.windowDays}일 뉴스가 없는 후보 (${noNews.length}곳)`, '');
    lines.push(noNews.map((r) => `- ${r.name}`).join('\n'), '');
    lines.push('> 뉴스가 없다고 활동이 없는 것은 아닙니다. 공식 공지·SNS·유튜브를 사람이 확인하세요.', '');
  }

  const resolvedNow = results.filter((r) => r.urlResolution?.url);
  if (resolvedNow.length) {
    lines.push(`## 공식 주소를 새로 찾은 후보 (${resolvedNow.length}곳)`, '');
    lines.push('| 후보 | 분야 | 이전 주소 | 새 주소 | 찾은 곳 | 확인 |');
    lines.push('|---|---|---|---|---|---|');
    for (const r of resolvedNow) {
      const res = r.urlResolution;
      lines.push(`| ${mdCell(r.name)} | ${mdCell(r.category)} | ${mdCell(res.from || '(없음)')} | ${res.url} | ${RESOLUTION_SOURCE_LABEL[res.source] || res.source} | HTTP ${res.verify?.status ?? '-'} |`);
    }
    lines.push('');
  }

  lines.push('## 후보별 전체 결과', '');
  lines.push('| 후보 | 분야 | 상태 | 공식 HTTP | 최근 뉴스 | 최신 기사 | 위험 뉴스 | 투명성 힌트 |');
  lines.push('|---|---|---|---|---|---|---|---|');
  for (const r of results) {
    lines.push(`| ${mdCell(r.name)} | ${mdCell(r.category)} | ${r.status} | ${r.official?.status ?? '-'} | ${r.news?.recentCount ?? 0} | ${r.news?.latestDate || '-'} | ${r.news?.riskNewsCount ?? 0} | ${mdCell((r.transparencyHints || []).map((h) => h.word).join(', '))} |`);
  }
  lines.push('');
  return `${lines.join('\n')}\n`;
}
