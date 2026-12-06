// 공식 홈페이지 자동 해석 — 후보의 officialUrl 이 없거나 수상 명단·보도자료 같은
// 공용 목록 주소일 때, 출처에 맞는 공식 창구에서 개별 홈페이지를 찾아 HTTP 로 확인한다.
//
//   guidestar-star          → 가이드스타 검색 API + 법인 상세 API(homepage 필드)
//   기업 인증 출처           → 사람인 기업정보 JSON-LD sameAs
//   gplay-best              → 구글 플레이 검색 + 상세 페이지 og:title 확인
//
// 지키는 선:
//   - 이름이 맞지 않으면 채택하지 않는다(동명이인·유사 상호 방지).
//   - HTTP 200(2xx·3xx)으로 열리고 HTML 인 주소만 채택한다.
//   - 채택은 applyResolution 으로만 하고, --dry-run 에서는 부르지 않는다.
//   - 외부 의존성 없음. 네트워크는 fetchImpl 로 바꿔 끼울 수 있어 테스트에서 모킹한다.
import { decodeEntities, extractTitle } from './html.mjs';

export const RESOLVE_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0 Safari/537.36';

const GUIDESTAR_BASE = 'https://www.guidestar.or.kr';
const SARAMIN_BASE = 'https://www.saramin.co.kr';
const PLAY_BASE = 'https://play.google.com';
const MAX_TEXT = 4 * 1024 * 1024;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------- 출처 → 해석기

/**
 * 출처 id → 자동 해석 방식.
 * 기업 인증 출처는 사람인 기업정보를 쓰고, 목록에 없는 출처는 해석하지 않는다.
 */
export const SOURCE_RESOLVERS = {
  'guidestar-star': 'guidestar',
  'bcorp-kr': 'saramin',
  'good-company-gg': 'saramin',
  'social-enterprise': 'saramin',
  'family-friendly': 'saramin',
  'gplay-best': 'play-store',
};

export const RESOLVE_SOURCE_LABEL = {
  guidestar: '가이드스타',
  saramin: '사람인 기업정보',
  'play-store': '구글 플레이',
};

export function primarySourceId(candidate) {
  const evidence = candidate?.evidence || [];
  const primary = evidence.find((e) => e.primary) || evidence[0] || {};
  return primary.sourceId || '';
}

export function resolverFor(candidate) {
  return SOURCE_RESOLVERS[primarySourceId(candidate)] || '';
}

// ---------------------------------------------------------------- 공용 목록 주소

/**
 * 개별 기관·기업의 공식 홈페이지가 아니라 여러 후보가 함께 쓰는 목록·보도자료 주소.
 * host 는 하위 도메인까지 본다(gnews.gg.go.kr, static.kosaf.go.kr …).
 */
export const SHARED_LIST_RULES = [
  { host: 'guidestar.or.kr', path: /^\/web\/star\/list\b/ },
  { host: 'ffsb.kr' },
  { host: 'gg.go.kr' },
  { host: 'mois.go.kr' },
  { host: 'mohw.go.kr' },
  { host: 'kosaf.go.kr' },
  { host: 'sanghun.go.kr' },
  { host: 'korea.kr', path: /^\/(briefing|policy|news)\// },
  { host: 'blog.google', path: /googleplay-best/i },
  { host: 'mpm.go.kr' },
  { host: 'v1365.or.kr', path: /\/honor\b/ },
];

function hostMatches(host, ruleHost) {
  return host === ruleHost || host.endsWith(`.${ruleHost}`);
}

function parseUrl(raw) {
  const s = String(raw || '').trim();
  if (!s) return null;
  try {
    return new URL(/^https?:\/\//i.test(s) ? s : `https://${s.replace(/^\/+/, '')}`);
  } catch {
    return null;
  }
}

/**
 * 목록 주소인지 판정한다.
 * 같은 주소를 후보 두 곳 이상이 쓰고 있으면(sharedBy > 1) 그것도 함께 본다.
 * @returns {{shared:boolean, reason:'known-list'|'shared-count'|'ok'|'missing'|'invalid', rule?:object}}
 */
export function isSharedListUrl(url, { sharedBy = 0 } = {}) {
  const u = parseUrl(url);
  if (!u) return { shared: false, reason: String(url || '').trim() ? 'invalid' : 'missing' };
  const host = u.hostname.toLowerCase();
  const rule = SHARED_LIST_RULES.find((r) => hostMatches(host, r.host) && (!r.path || r.path.test(u.pathname)));
  if (rule) return { shared: true, reason: 'known-list', rule };
  if (sharedBy > 1) return { shared: true, reason: 'shared-count' };
  return { shared: false, reason: 'ok' };
}

/** 후보 묶음에서 같은 officialUrl 을 쓰는 곳의 수를 센다. */
export function sharedUrlCounts(candidates = []) {
  const counts = new Map();
  for (const c of candidates) {
    const url = String(c?.officialUrl || '').trim();
    if (!url) continue;
    counts.set(url, (counts.get(url) || 0) + 1);
  }
  return counts;
}

export function isSampleCandidate(candidate) {
  return String(candidate?.name || '').startsWith('[샘플]');
}

/**
 * 이 후보의 주소를 다시 찾아야 하는지.
 * @returns {{needed:boolean, reason:string}}
 */
export function resolutionNeed(candidate, { sharedBy = 0 } = {}) {
  if (!candidate) return { needed: false, reason: 'none' };
  if (isSampleCandidate(candidate)) return { needed: false, reason: 'sample' };
  const url = String(candidate.officialUrl || '').trim();
  if (!url) return { needed: true, reason: 'missing' };
  const shared = isSharedListUrl(url, { sharedBy });
  if (shared.reason === 'known-list') return { needed: true, reason: shared.reason };
  // 이미 해석·확인해 둔 주소면 같은 주소를 쓰는 후보가 있어도 다시 찾지 않는다.
  if (shared.shared && !candidate.officialUrlSource) return { needed: true, reason: shared.reason };
  return { needed: false, reason: 'ok' };
}

// ---------------------------------------------------------------- 이름 맞추기

const LEGAL_PREFIX = /^(재단법인|사단법인|사회복지법인|학교법인|의료법인|공익법인|복지법인|비영리법인|법인|주식회사|유한회사|유한책임회사|합자회사|합명회사)/;
const LEGAL_MARK_G = /\(주\)|\(유\)|\(사\)|\(재\)|\(학\)|㈜/g;
const LEGAL_WORD_G = /재단법인|사단법인|사회복지법인|학교법인|의료법인|공익법인|복지법인|비영리법인|주식회사|유한책임회사|유한회사|합자회사|합명회사/g;

/**
 * 이름 비교용 정규화. 법인 격자·괄호 별칭·공백·문장부호를 걷어낸다.
 * '주식회사 다누시스' · '㈜다누시스' · '(주)다누시스' → '다누시스'
 */
export function normalizeName(name = '') {
  let s = String(name).normalize('NFKC');
  s = s.replace(LEGAL_MARK_G, ' ');
  // 괄호 별칭은 비교에서 뺀다 — '컷츠메이크(Cuts Make)' → '컷츠메이크'
  s = s.replace(/[（(][^)）]*[)）]/g, ' ');
  s = s.replace(LEGAL_WORD_G, ' ');
  let prev;
  do { prev = s; s = s.replace(LEGAL_PREFIX, ' '); } while (s !== prev);
  s = s
    .replace(/[\s\u3000]+/g, '')
    .replace(/[·.,'"“”‘’<>《》:;/\\\-–—_|]/g, '')
    .toLowerCase();
  return s;
}

/**
 * 두 이름의 관계. 짧은 쪽이 4글자 이상이고 긴 이름의 75% 이상일 때만 'contains' 로 본다.
 * ('푸디스트' vs '사조푸디스트' 같은 모회사·계열사 혼동을 막는다)
 */
export function nameRelation(a, b) {
  const x = normalizeName(a);
  const y = normalizeName(b);
  if (!x || !y) return 'none';
  if (x === y) return 'exact';
  const [short, long] = x.length <= y.length ? [x, y] : [y, x];
  if (short.length >= 4 && long.includes(short) && short.length / long.length >= 0.75) return 'contains';
  return 'none';
}

/** 검색어로 쓸 이름 — 괄호 별칭과 법인 격자를 걷어낸다. */
export function cleanSearchName(name = '') {
  const raw = String(name).trim();
  const s = raw
    .normalize('NFKC')
    .replace(/[（(][^)）]*[)）]/g, ' ')
    .replace(LEGAL_MARK_G, ' ')
    .replace(LEGAL_WORD_G, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return s || raw;
}

// ---------------------------------------------------------------- 네트워크

/** fetch 한 번. 실패해도 던지지 않고 결과 객체로 돌려준다(5xx·네트워크 오류만 한 번 더). */
export async function fetchText(url, {
  fetch: fetchImpl = globalThis.fetch,
  timeoutMs = 20000,
  headers = {},
  method = 'GET',
  body,
  retries = 1,
} = {}) {
  const started = Date.now();
  let last = { ok: false, status: 0, url, finalUrl: url, text: '', contentType: '', error: '요청 없음', elapsedMs: 0 };
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      const res = await fetchImpl(url, {
        method,
        body,
        redirect: 'follow',
        headers: {
          'user-agent': RESOLVE_UA,
          'accept-language': 'ko-KR,ko;q=0.9',
          ...headers,
        },
        signal: AbortSignal.timeout(timeoutMs),
      });
      const contentType = res.headers?.get?.('content-type') || '';
      const text = String((await res.text()) || '').slice(0, MAX_TEXT);
      last = {
        ok: Boolean(res.ok),
        status: Number(res.status) || 0,
        url,
        finalUrl: res.url || url,
        text,
        contentType,
        error: res.ok ? '' : `HTTP ${res.status}`,
        elapsedMs: Date.now() - started,
      };
      // 4xx 는 다시 불러도 같다.
      if (res.ok || (last.status >= 400 && last.status < 500)) return last;
    } catch (err) {
      last = {
        ok: false,
        status: 0,
        url,
        finalUrl: url,
        text: '',
        contentType: '',
        error: err?.name === 'TimeoutError' || err?.name === 'AbortError' ? `timeout ${timeoutMs}ms` : String(err?.message || err),
        elapsedMs: Date.now() - started,
      };
    }
    if (attempt < retries) await sleep(800);
  }
  return last;
}

/**
 * 같은 호스트에는 간격을 두고 요청하는 fetch 래퍼. 예의상 rate limit.
 * fetchText 의 `fetch` 옵션 자리에 그대로 넣는다.
 */
export function createPoliteFetch({ fetchImpl = globalThis.fetch, defaultGapMs = 450, gaps = {} } = {}) {
  const last = new Map();
  const polite = async (url, opts = {}) => {
    let host = '';
    try { host = new URL(url).hostname; } catch { /* ignore */ }
    const gap = gaps[host] ?? defaultGapMs;
    const wait = gap - (Date.now() - (last.get(host) || 0));
    if (wait > 0) await sleep(wait);
    const res = await fetchImpl(url, opts);
    last.set(host, Date.now());
    return res;
  };
  polite.lastHit = last;
  return polite;
}

/** 'www.example.kr' → 'https://www.example.kr/', 주소가 아니면 '' */
export function normalizeHomepageUrl(raw = '') {
  const s = String(raw).trim().replace(/^["'<>]+|["'<>]+$/g, '');
  if (!s || /^(mailto:|tel:|javascript:)/i.test(s)) return '';
  const u = parseUrl(s);
  if (!u) return '';
  if (!/^https?:$/.test(u.protocol)) return '';
  if (!u.hostname.includes('.')) return '';
  return u.href;
}

/** https → http 순서로 시도할 주소 목록 */
export function homepageTries(raw = '') {
  const u = normalizeHomepageUrl(raw);
  if (!u) return [];
  const tries = [u];
  if (u.startsWith('https://')) tries.push(`http://${u.slice(8)}`);
  return tries;
}

/** 등록처·목록 주소는 개별 홈페이지로 채택하지 않는다. */
export function isRejectedHomepage(url) {
  const u = parseUrl(url);
  if (!u) return true;
  const host = u.hostname.toLowerCase();
  if (host === 'example.com' || host.endsWith('.example.com')) return true;
  if (hostMatches(host, 'saramin.co.kr') || hostMatches(host, 'play.google.com')) return true;
  return isSharedListUrl(u.href).shared;
}

export function isHttpOk(status) {
  return status >= 200 && status < 400;
}

/**
 * 후보 홈페이지 주소가 실제로 열리는지 확인한다(HTTP 200 대역 + HTML).
 * https 가 막히면 http 로 한 번 더 본다.
 * @returns {{ok:boolean,status:number,url:string,finalUrl:string,title:string,contentType?:string,text?:string,error:string}}
 */
export async function verifyHomepage(rawUrl, { fetch: feedFetch, timeoutMs = 20000 } = {}) {
  const tries = homepageTries(rawUrl);
  if (!tries.length) return { ok: false, status: 0, url: '', finalUrl: '', title: '', error: '주소 없음' };
  let last = { ok: false, status: 0, url: '', finalUrl: '', title: '', error: '확인 실패' };
  for (const url of tries) {
    if (isRejectedHomepage(url)) {
      last = { ok: false, status: 0, url, finalUrl: url, title: '', error: '등록처·목록 주소는 공식 홈페이지로 쓰지 않음' };
      continue;
    }
    const res = await fetchText(url, {
      fetch: feedFetch,
      timeoutMs,
      headers: { accept: 'text/html,application/xhtml+xml,*/*;q=0.8' },
    });
    const htmlLike = !res.contentType || /text|html|xml/i.test(res.contentType);
    const ok = res.ok && htmlLike && isHttpOk(res.status);
    const title = ok ? extractTitle(res.text) : '';
    const blocked = res.status === 401 || res.status === 403 || res.status === 429;
    const error = ok
      ? ''
      : !htmlLike
        ? `HTML 아님(${res.contentType})`
        : blocked
          ? `HTTP ${res.status} (차단 — 브라우저에서 직접 확인)`
          : (res.error || `HTTP ${res.status}`);
    last = {
      ok,
      status: res.status,
      url,
      finalUrl: res.finalUrl || url,
      title,
      contentType: res.contentType,
      text: ok ? res.text : '',
      error,
    };
    if (ok) return last;
  }
  return last;
}

// ---------------------------------------------------------------- 가이드스타

export function guidestarSearchUrl(name, { rows = 30 } = {}) {
  const q = `text:${cleanSearchName(name) || String(name || '').trim()};pageRowCount:${rows};`;
  return `${GUIDESTAR_BASE}/web/gs/eval/result/search/list?pagenum=1&q=${encodeURIComponent(q)}`;
}

export function guidestarDetailUrl() {
  return `${GUIDESTAR_BASE}/web/gs/eval/result/npo/detail`;
}

/** 검색 응답 → 후보 행 목록 */
export function parseGuidestarSearch(payload) {
  const rows = Array.isArray(payload?.body) ? payload.body : [];
  return rows
    .map((r) => ({
      orgName: String(r?.orgName || '').trim(),
      orgId: r?.orgId || '',
      minwonId: r?.minwonId || '',
      starCnt: Number(r?.starCnt) || 0,
      announceDay: String(r?.announceDay || ''),
    }))
    .filter((r) => r.orgName && r.orgId);
}

/** 이름이 맞는 행 하나. 정확 일치를 먼저 보고, 포함 일치가 하나뿐일 때만 쓴다. */
export function pickGuidestarRow(name, rows = []) {
  const target = normalizeName(name);
  if (!target) return null;
  const rank = (r) => r.starCnt * 10000 + (Number(r.announceDay) || 0) / 100;
  const exact = rows.filter((r) => normalizeName(r.orgName) === target);
  if (exact.length) return [...exact].sort((a, b) => rank(b) - rank(a))[0];
  const loose = rows.filter((r) => nameRelation(name, r.orgName) === 'contains');
  return loose.length === 1 ? loose[0] : null;
}

/** 법인 상세 응답 → {orgName, homepage} */
export function parseGuidestarDetail(payload) {
  const body = payload?.body || {};
  const detail = Array.isArray(body.npoDetailList) ? body.npoDetailList[0] : null;
  const recent = body.npoRecentDetail || {};
  return {
    orgName: String(recent.orgName || detail?.orgName || '').trim(),
    homepage: String(recent.homepage || detail?.homepage || '').trim(),
  };
}

export async function resolveGuidestar(name, { fetch: feedFetch, timeoutMs = 20000, detailTimeoutMs = 45000 } = {}) {
  const search = await fetchText(guidestarSearchUrl(name), {
    fetch: feedFetch, timeoutMs, headers: { accept: 'application/json' },
  });
  if (!search.ok) return { error: `가이드스타 검색 실패(${search.error || `HTTP ${search.status}`})` };
  let payload;
  try { payload = JSON.parse(search.text); } catch { return { error: '가이드스타 검색 응답을 읽지 못함' }; }
  const rows = parseGuidestarSearch(payload);
  const row = pickGuidestarRow(name, rows);
  if (!row) {
    return { error: '가이드스타에서 이름이 맞는 법인을 찾지 못함', tried: rows.slice(0, 5).map((r) => r.orgName) };
  }

  const detail = await fetchText(guidestarDetailUrl(), {
    fetch: feedFetch,
    timeoutMs: Math.max(timeoutMs, detailTimeoutMs),
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ orgId: row.orgId, minwonId: row.minwonId }),
  });
  if (!detail.ok) return { error: `가이드스타 상세 실패(${detail.error || `HTTP ${detail.status}`})`, matchedName: row.orgName };
  let detailPayload;
  try { detailPayload = JSON.parse(detail.text); } catch { return { error: '가이드스타 상세 응답을 읽지 못함', matchedName: row.orgName }; }

  const { orgName, homepage } = parseGuidestarDetail(detailPayload);
  if (!homepage) return { error: '가이드스타에 등록된 홈페이지가 없음', matchedName: orgName || row.orgName };
  if (nameRelation(name, orgName || row.orgName) === 'none') {
    return { error: `법인 이름 불일치(${orgName || row.orgName})`, matchedName: orgName || row.orgName };
  }

  const verify = await verifyHomepage(homepage, { fetch: feedFetch, timeoutMs });
  if (!verify.ok) {
    return { error: `홈페이지 확인 실패(${verify.error || `HTTP ${verify.status}`})`, matchedName: orgName || row.orgName, homepage };
  }
  return { url: verify.finalUrl || verify.url, source: 'guidestar', matchedName: orgName || row.orgName, homepage, verify };
}

// ---------------------------------------------------------------- 사람인

export function saraminSearchUrl(name) {
  const q = cleanSearchName(name) || String(name || '').trim();
  return `${SARAMIN_BASE}/zf_user/search/company?searchword=${encodeURIComponent(q)}`;
}

export function saraminViewUrl(csn) {
  return `${SARAMIN_BASE}/zf_user/company-info/view?csn=${encodeURIComponent(csn)}`;
}

/** 기업 검색 결과 HTML → [{csn, name}] */
export function parseSaraminList(html = '') {
  const out = [];
  const seen = new Set();
  const re = /<h2 class="corp_name"><a href="\/zf_user\/company-info\/view\?csn=([^"]+)" title="([^"]*)"/g;
  let m;
  while ((m = re.exec(html))) {
    const csn = decodeEntities(m[1]).trim();
    const name = decodeEntities(m[2].replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();
    if (!csn || !name || seen.has(csn)) continue;
    seen.add(csn);
    out.push({ csn, name });
  }
  return out;
}

/** 이름이 맞는 기업 하나. 정확 일치 우선, 포함 일치가 하나뿐일 때만. */
export function pickSaraminCompany(name, list = []) {
  const exact = list.filter((x) => normalizeName(x.name) === normalizeName(name));
  if (exact.length) return exact[0];
  const loose = list.filter((x) => nameRelation(name, x.name) === 'contains');
  return loose.length === 1 ? loose[0] : null;
}

const SOCIAL_HOSTS = [
  'facebook.com', 'instagram.com', 'youtube.com', 'youtu.be', 'linkedin.com',
  'twitter.com', 'x.com', 'blog.naver.com', 'band.us', 'tistory.com', 'notion.site',
];

function isSocialHost(host) {
  return SOCIAL_HOSTS.some((h) => hostMatches(host, h));
}

/**
 * 기업정보 HTML 의 JSON-LD(Organization) 에서 법인명과 sameAs(홈페이지 후보)를 뽑는다.
 * @returns {{legalName:string, name:string, homepage:string, homepages:string[]}}
 */
export function parseSaraminCompany(html = '') {
  const blocks = [...String(html).matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  let legalName = '';
  let name = '';
  const same = [];
  for (const block of blocks) {
    let json;
    try { json = JSON.parse(block.trim()); } catch { continue; }
    const items = Array.isArray(json?.['@graph']) ? json['@graph'] : (Array.isArray(json) ? json : [json]);
    for (const it of items) {
      if (!it || typeof it !== 'object') continue;
      const type = String(it['@type'] || '');
      if (!/Organization|Corporation|Company/i.test(type)) continue;
      legalName = legalName || String(it.legalName || '').trim();
      name = name || String(it.name || '').trim();
      if (Array.isArray(it.sameAs)) same.push(...it.sameAs.map(String));
      else if (it.sameAs) same.push(String(it.sameAs));
    }
  }
  const urls = same
    .filter((u) => /\./.test(String(u)))
    .map((u) => normalizeHomepageUrl(u))
    .filter(Boolean)
    .filter((u) => !isRejectedHomepage(u));
  // SNS 보다 자체 도메인을 먼저 쓴다.
  const own = urls.filter((u) => !isSocialHost(parseUrl(u)?.hostname.toLowerCase() || ''));
  const ordered = [...new Set([...own, ...urls])];
  return { legalName, name, homepages: ordered, homepage: ordered[0] || '' };
}

export async function resolveSaramin(name, { fetch: feedFetch, timeoutMs = 20000 } = {}) {
  const listRes = await fetchText(saraminSearchUrl(name), { fetch: feedFetch, timeoutMs });
  if (!listRes.ok) return { error: `사람인 검색 실패(${listRes.error || `HTTP ${listRes.status}`})` };
  const list = parseSaraminList(listRes.text);
  const picked = pickSaraminCompany(name, list);
  if (!picked) {
    return { error: '사람인에서 이름이 맞는 기업을 찾지 못함', tried: list.slice(0, 5).map((x) => x.name) };
  }

  const view = await fetchText(saraminViewUrl(picked.csn), { fetch: feedFetch, timeoutMs });
  if (!view.ok) return { error: `사람인 기업정보 실패(${view.error || `HTTP ${view.status}`})`, matchedName: picked.name };
  const parsed = parseSaraminCompany(view.text);
  const names = [picked.name, parsed.name, parsed.legalName].filter(Boolean);
  const relation = names.map((n) => nameRelation(name, n)).find((r) => r !== 'none') || 'none';
  if (relation === 'none') {
    return { error: `기업 이름 불일치(${parsed.legalName || picked.name})`, matchedName: picked.name };
  }
  if (!parsed.homepage) return { error: '사람인 기업정보에 홈페이지(sameAs)가 없음', matchedName: parsed.legalName || picked.name };

  const verify = await verifyHomepage(parsed.homepage, { fetch: feedFetch, timeoutMs });
  if (!verify.ok) {
    return { error: `홈페이지 확인 실패(${verify.error || `HTTP ${verify.status}`})`, matchedName: parsed.legalName || picked.name, homepage: parsed.homepage };
  }
  return {
    url: verify.finalUrl || verify.url,
    source: 'saramin',
    matchedName: parsed.legalName || picked.name,
    homepage: parsed.homepage,
    verify,
  };
}

// ---------------------------------------------------------------- 구글 플레이

/** '컷츠메이크(Cuts Make)' → ['컷츠메이크', 'Cuts Make'] */
export function appAliases(name = '') {
  const raw = String(name).trim();
  const m = /^(.*?)\s*[（(]([^)）]+)[)）]\s*$/.exec(raw);
  const list = m ? [m[1].trim(), m[2].trim()] : [raw];
  return [...new Set(list.filter((s) => s && s.length >= 2))];
}

export function playSearchUrl(query) {
  return `${PLAY_BASE}/store/search?q=${encodeURIComponent(query)}&c=apps&hl=ko&gl=KR`;
}

export function playAppUrl(id) {
  return `${PLAY_BASE}/store/apps/details?id=${encodeURIComponent(id)}&hl=ko`;
}

/** 검색 결과 HTML → 앱 카드 목록 (구글 플레이 목록 마크업 기준) */
export function parsePlaySearch(html = '') {
  const out = [];
  const seen = new Set();
  const parts = String(html).split('<a class="Si6A0c Gy4nib"');
  for (const part of parts.slice(1)) {
    const id = /href="\/store\/apps\/details\?id=([a-zA-Z0-9_.]+)[^"]*"/.exec(part);
    if (!id || seen.has(id[1])) continue;
    const title = /<span class="DdYX5">([^<]{1,160})<\/span>/.exec(part);
    const developer = /<span class="wMUdtb">([^<]{1,160})<\/span>/.exec(part);
    seen.add(id[1]);
    out.push({
      id: id[1],
      title: decodeEntities(title ? title[1] : '').replace(/\s+/g, ' ').trim(),
      developer: decodeEntities(developer ? developer[1] : '').replace(/\s+/g, ' ').trim(),
    });
    if (out.length >= 40) break;
  }
  return out;
}

/** 상세 페이지의 앱 이름(og:title) — '컷츠메이크 - Android 앱 Google Play' → '컷츠메이크' */
export function cleanAppTitle(title = '') {
  return String(title)
    .replace(/\s*[-–|]\s*(Android 앱 Google Play|Google Play 앱|Apps on Google Play)\s*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parsePlayTitle(html = '') {
  const og = /<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']*)["']/i.exec(String(html));
  const raw = og ? og[1] : (/<title[^>]*>([\s\S]{0,300}?)<\/title>/i.exec(String(html)) || [])[1] || '';
  return cleanAppTitle(decodeEntities(raw));
}

function normalizeAppName(s = '') {
  return String(s).normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').replace(/^[·.\-–—:]+|[·.\-–—:]+$/g, '').trim();
}

const WORD_CHAR = /[\p{L}\p{N}]/u;

/**
 * 앱 이름 대조 점수. 낱말 경계를 지켜 '세이브'가 '세이브힐즈'에 붙는 것을 막는다.
 * 100 이름 같음 · 90 이름으로 시작 · 75(5글자 이상) 중간에 낱말로 포함 · 0 아님
 */
export function scoreAppTitle(alias, title) {
  const a = normalizeAppName(alias);
  const t = normalizeAppName(title);
  if (!a || !t) return 0;
  if (t === a) return 100;
  if (t.startsWith(a) && !WORD_CHAR.test(t[a.length] || ' ')) return 90;
  const at = t.indexOf(a);
  if (at > 0 && a.length >= 5) {
    const before = t[at - 1] || ' ';
    const after = t[at + a.length] || ' ';
    if (!WORD_CHAR.test(before) && !WORD_CHAR.test(after)) return 75;
  }
  return 0;
}

export async function resolvePlay(name, { fetch: feedFetch, timeoutMs = 20000, maxChecks = 3 } = {}) {
  const aliases = appAliases(name);
  const cards = new Map();
  const queries = [];
  // 한국어 이름이 있으면 그 이름으로 검색된 앱만 본다. 영어 별칭만으로 찾으면
  // 'Save.'·'E-Score' 처럼 같은 철자의 외국 앱이 걸린다.
  const primary = aliases[0];
  const searchAliases = /[가-힣]/.test(primary) ? [primary] : aliases;
  for (const q of searchAliases) {
    const res = await fetchText(playSearchUrl(q), { fetch: feedFetch, timeoutMs });
    const found = res.ok ? parsePlaySearch(res.text) : [];
    queries.push({ q, status: res.status, found: found.length });
    for (const card of found) {
      const score = Math.max(0, ...aliases.map((a) => scoreAppTitle(a, card.title)));
      const prev = cards.get(card.id);
      if (!prev || score > prev.score) cards.set(card.id, { ...card, score });
    }
  }
  const ranked = [...cards.values()].filter((c) => c.score > 0).sort((a, b) => b.score - a.score).slice(0, maxChecks);
  if (!ranked.length) return { error: '구글 플레이 검색에서 이름이 맞는 앱을 찾지 못함', tried: queries };

  for (const card of ranked) {
    const detail = await fetchText(playAppUrl(card.id), { fetch: feedFetch, timeoutMs });
    if (!detail.ok) continue;
    const title = parsePlayTitle(detail.text);
    const score = Math.max(0, ...aliases.map((a) => scoreAppTitle(a, title)));
    if (score < 100) continue; // 상세 페이지의 앱 이름이 후보 이름과 같아야 채택한다(비슷한 다른 앱 배제)
    return {
      url: playAppUrl(card.id),
      source: 'play-store',
      matchedName: title,
      matchedApp: { id: card.id, title, score },
      verify: { ok: true, status: detail.status, url: playAppUrl(card.id), finalUrl: detail.finalUrl, title, contentType: detail.contentType, text: detail.text },
    };
  }
  return { error: '앱 상세 페이지 이름이 후보와 맞지 않음', tried: ranked.map((c) => `${c.title}(${c.id})`) };
}

// ---------------------------------------------------------------- 조합

/**
 * 후보 하나의 공식 주소를 해석한다. 저장은 하지 않는다.
 * @returns {Promise<object>} {attempted, reason, source, from, url, error, verify, page, matchedName}
 */
export async function resolveOfficialUrl(candidate, {
  fetch: feedFetch,
  sharedBy = 0,
  timeoutMs = 20000,
  force = false,
} = {}) {
  const from = String(candidate?.officialUrl || '').trim();
  const need = resolutionNeed(candidate, { sharedBy });
  const base = { attempted: false, reason: need.reason, source: '', from, name: candidate?.name || '' };
  if (isSampleCandidate(candidate)) return { ...base, reason: 'sample', url: '', error: '' };
  if (!force && !need.needed) return { ...base, url: '', error: '' };

  const source = resolverFor(candidate);
  if (!source) return { ...base, reason: 'no-resolver', url: '', error: '이 출처는 자동 해석 대상이 아님' };
  const call = { attempted: true, reason: need.reason, source, from, name: base.name };

  let out;
  try {
    if (source === 'guidestar') out = await resolveGuidestar(candidate.name, { fetch: feedFetch, timeoutMs });
    else if (source === 'saramin') out = await resolveSaramin(candidate.name, { fetch: feedFetch, timeoutMs });
    else out = await resolvePlay(candidate.name, { fetch: feedFetch, timeoutMs });
  } catch (err) {
    out = { error: `해석 중 오류: ${err?.message || err}` };
  }

  if (!out?.url) {
    return {
      ...call,
      url: '',
      error: out?.error || '해석 실패',
      matchedName: out?.matchedName || '',
      tried: out?.tried || null,
    };
  }
  const page = out.verify
    ? {
      ok: true,
      status: out.verify.status,
      url: out.url,
      finalUrl: out.verify.finalUrl || out.url,
      title: out.verify.title || '',
      text: out.verify.text || '',
      contentType: out.verify.contentType || 'text/html',
      elapsedMs: 0,
    }
    : undefined;
  return {
    ...call,
    url: out.url,
    error: '',
    verify: out.verify,
    page,
    matchedName: out.matchedName || '',
    matchedApp: out.matchedApp || null,
    homepage: out.homepage || '',
  };
}

/**
 * 해석 결과를 후보에 반영한다. --dry-run 에서는 부르지 않는다.
 * @returns {boolean} 실제로 바뀌었는지
 */
export function applyResolution(candidate, result, { asOf = '', dryRun = false } = {}) {
  if (!candidate || !result?.url) return false;
  if (result.url === candidate.officialUrl) return false;
  if (dryRun) return true; // 화면에는 반영된 것으로 보이되 파일은 쓰지 않는다
  candidate.officialUrl = result.url;
  candidate.officialUrlSource = result.source;
  candidate.officialUrlCheckedAt = asOf || candidate.officialUrlCheckedAt || '';
  return true;
}

/** 이번 실행의 해석 집계 */
export function summarizeResolutions(items = []) {
  const summary = { attempted: 0, resolved: 0, failed: 0, skipped: 0, bySource: {}, reasons: {}, failures: [] };
  for (const it of items) {
    if (!it) continue;
    const reason = it.reason || 'none';
    summary.reasons[reason] = (summary.reasons[reason] || 0) + 1;
    if (!it.attempted) { summary.skipped += 1; continue; }
    summary.attempted += 1;
    if (it.url) {
      summary.resolved += 1;
      summary.bySource[it.source] = (summary.bySource[it.source] || 0) + 1;
    } else {
      summary.failed += 1;
      if (summary.failures.length < 20) summary.failures.push({ name: it.name, source: it.source, error: it.error });
    }
  }
  return summary;
}
