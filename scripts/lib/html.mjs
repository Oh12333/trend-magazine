// HTML에서 제목·링크·텍스트를 뽑는 최소 도구 (정규식 기반, 의존성 없음)
const ENTITIES = {
  '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&apos;': "'", '&nbsp;': ' ',
};

export function decodeEntities(str = '') {
  return str
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&[a-z#0-9]+;/gi, (m) => ENTITIES[m.toLowerCase()] ?? m);
}

export function stripTags(html = '') {
  return decodeEntities(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|li|tr|h[1-6])>/gi, '\n')
      .replace(/<[^>]+>/g, ' '),
  )
    .replace(/[ \t\f\v]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function extractTitle(html = '') {
  const og = /<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i.exec(html);
  if (og) return decodeEntities(og[1]).trim();
  const t = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  return t ? decodeEntities(t[1]).replace(/\s+/g, ' ').trim() : '';
}

export function extractMetaDescription(html = '') {
  const m = /<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i.exec(html);
  return m ? decodeEntities(m[1]).trim() : '';
}

function absolutize(href, base) {
  try { return new URL(decodeEntities(href), base).href; } catch { return null; }
}

/**
 * <a> 태그를 뽑는다.
 * @param {string} html
 * @param {string} baseUrl
 * @param {{pattern?:string|RegExp, maxItems?:number}} opts pattern은 href 또는 앵커 텍스트에 적용
 */
export function extractAnchors(html, baseUrl, { pattern, maxItems = 300 } = {}) {
  const re = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
  const out = [];
  const seen = new Set();
  let m;
  while ((m = re.exec(html)) && out.length < maxItems) {
    const attrs = m[1];
    const hrefM = /href\s*=\s*["']([^"']+)["']/i.exec(attrs);
    if (!hrefM) continue;
    const href = absolutize(hrefM[1], baseUrl);
    if (!href || href.startsWith('javascript:') || href.startsWith('mailto:')) continue;
    const text = stripTags(m[2]).replace(/\s+/g, ' ').trim();
    const label = text || (/title\s*=\s*["']([^"']+)["']/i.exec(attrs)?.[1] ?? '');
    if (!label || label.length < 2) continue;
    if (pattern) {
      const p = pattern instanceof RegExp ? pattern : new RegExp(pattern, 'i');
      if (!p.test(href) && !p.test(label)) continue;
    }
    const key = `${href}|${label}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ href, label });
  }
  return out;
}

/** 결격 키워드 묶음 — Section 3의 온라인 확인용 */
export const KEYWORD_GROUPS = {
  religion: {
    label: '종교 단체·재단 의심',
    words: ['종교법인', '종교 법인', '교회', '성당', '사찰', '선교', '포교', '목사', '신부', '스님', '법회', '예배', '교단', '종단', '선원', '수도원'],
  },
  gacha: {
    label: '확률형 아이템·가챠 의심',
    words: ['확률형 아이템', '확률형아이템', '가챠', '뽑기', '루트박스', 'loot box', 'lootbox', '유료 뽑기'],
  },
  adult: {
    label: '선정성·성인 콘텐츠 의심',
    words: ['성인', '19금', '야설', '도박', '카지노', '베팅', '토토'],
  },
  politics: {
    label: '정치 편향·선거 의심',
    words: ['정당', '후보 지지', '선거운동', '당원', '국회의원 선거'],
  },
  pseudo: {
    label: '허위·과장 의심',
    words: ['만병통치', '암 치료', '부적', '액운', '재물운', '100% 보장', '무조건 수익', '원금 보장'],
  },
};

/** 텍스트에서 키워드 그룹별 적중을 찾는다. 적중어를 그대로 돌려주어 운영자가 판단하게 한다. */
export function findFlags(text = '', groups = KEYWORD_GROUPS) {
  const haystack = text.toLowerCase();
  const flags = [];
  for (const [key, group] of Object.entries(groups)) {
    const hits = group.words.filter((w) => haystack.includes(w.toLowerCase()));
    if (hits.length) flags.push({ key, label: group.label, hits: [...new Set(hits)] });
  }
  return flags;
}

/** 같은 이름인지 비교하기 위한 간단 유사도 (토큰 자카드) */
export function similarity(a, b) {
  const norm = (s) => new Set(String(s).replace(/[^\p{L}\p{N} ]/gu, ' ').toLowerCase().split(/\s+/).filter(Boolean));
  const A = norm(a); const B = norm(b);
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const t of A) if (B.has(t)) inter += 1;
  return inter / (A.size + B.size - inter);
}
