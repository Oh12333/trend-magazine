/**
 * 텍스트 도우미.
 *
 *  · 엔티티 해독 (&amp; &#8217; &nbsp; …)
 *  · HTML 태그 제거 (스크립트·스타일 통째로)
 *  · XSS 이스케이프
 *  · 리드 문장 자르기
 *  · 제목 토큰화 (4.1조 / 3.5% 같은 소수를 쪼개지 않음)
 *
 * 외부 패키지 없이 Node 22 표준 기능만 씁니다.
 */

const NAMED_ENTITIES = Object.freeze({
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: '\u00a0',
  thinsp: ' ',
  ensp: ' ',
  emsp: ' ',
  hellip: '…',
  mdash: '—',
  ndash: '–',
  lsquo: '‘',
  rsquo: '’',
  sbquo: '‚',
  ldquo: '“',
  rdquo: '”',
  bdquo: '„',
  middot: '·',
  bull: '•',
  copy: '©',
  reg: '®',
  trade: '™',
  deg: '°',
  times: '×',
  divide: '÷',
  plusmn: '±',
  laquo: '«',
  raquo: '»',
  prime: '′',
  euro: '€',
  pound: '£',
  yen: '¥',
  cent: '¢',
  sect: '§',
  para: '¶',
  dagger: '†',
  permil: '‰',
  larr: '←',
  rarr: '→',
  harr: '↔',
  hearts: '♥',
  zwnj: '\u200c',
  zwj: '\u200d',
});

/**
 * XML/HTML 엔티티를 최대 `passes`번 해독합니다.
 * 두 번 감싼 피드(`&amp;#8217;`)도 한 번에 풀립니다.
 */
export function decodeEntities(value, passes = 3) {
  let out = String(value ?? '');
  for (let pass = 0; pass < passes; pass += 1) {
    const next = out.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z][a-zA-Z0-9]{1,31});/g, (match, body) => {
      if (body[0] === '#') {
        const isHex = body[1] === 'x' || body[1] === 'X';
        const code = Number.parseInt(isHex ? body.slice(2) : body.slice(1), isHex ? 16 : 10);
        if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff) return match;
        try {
          return String.fromCodePoint(code);
        } catch {
          return match;
        }
      }
      const named = NAMED_ENTITIES[body.toLowerCase()];
      return named === undefined ? match : named;
    });
    if (next === out) break;
    out = next;
  }
  return out;
}

const BLOCK_TAGS = /<\/?(?:p|div|br|li|ul|ol|tr|td|th|table|tbody|thead|h[1-6]|blockquote|section|article|figure|figcaption|hr)\b[^>]*>/gi;
const DANGEROUS_BLOCKS = /<(script|style|noscript|iframe|object|embed|svg|math)\b[^>]*>[\s\S]*?<\/\1\s*>/gi;

/**
 * HTML을 평문으로 바꿉니다. 태그를 지운 뒤 엔티티를 풀고,
 * 엔티티로 숨겨 둔 태그(&lt;script&gt;)까지 한 번 더 지웁니다.
 */
export function stripHtml(html) {
  let text = String(html ?? '');
  text = text.replace(DANGEROUS_BLOCKS, ' ');
  text = text.replace(/<!--[\s\S]*?-->/g, ' ');
  text = text.replace(BLOCK_TAGS, ' ');
  text = text.replace(/<[^>]*>/g, ' ');
  text = decodeEntities(text, 2);
  // 엔티티로 감싸 둔 태그가 드러난 경우 한 번 더 제거
  text = text.replace(/<[^>]*>/g, ' ');
  text = text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, ' ');
  // 마침표 뒤에 한글이 바로 붙은 경우(피드에서 흔함) 띄어 씁니다. 소수점은 건드리지 않습니다.
  text = text.replace(/(?<=[.!?。])(?=[가-힣])/gu, ' ');
  text = text.replace(/(?<=[가-힣][.!?。])(?=[A-Za-z])/gu, ' ');
  text = text.replace(/(?<=[가-힣][.!?。])(?=\d)/gu, ' ');
  return text.replace(/\s+/g, ' ').trim();
}

/** 제목·설명을 사이트에 쓸 수 있는 한 줄 평문으로 정리합니다. */
export function normalizeTitle(value, max = 300) {
  const text = stripHtml(value);
  if (!text) return '';
  return text.length > max ? `${text.slice(0, max).trimEnd()}…` : text;
}

const ESCAPE_MAP = Object.freeze({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
  '`': '&#96;',
});

/** 모든 동적 텍스트는 이 함수를 거쳐 HTML에 들어갑니다. */
export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"'`]/g, (char) => ESCAPE_MAP[char]);
}

/** 머리 기사에서 흔한 출처 표기([속보], (서울=연합뉴스))를 떼어 냅니다. */
export function stripDateline(value) {
  let out = String(value ?? '').trim();
  out = out.replace(
    /^\[(?:\s*(?:속보|단독|종합|포토|영상|인터뷰|사설|기고|칼럼|특파원|현장|1보|2보|3보|4보|5보)\s*)\]\s*/u,
    '',
  );
  out = out.replace(/^\([^()]{0,30}?=\s*(?:연합뉴스|뉴시스|뉴스1|공감언론|특파원)\)\s*(?:(?:[가-힣]{2,5}\s*){1,3}(?:기자|특파원|통신원)\s*=?\s*)?/u, '');
  out = out.replace(/^(?:[가-힣]{2,5}\s*){1,3}(?:기자|특파원|통신원)\s*=\s*/u, '');
  out = out.replace(/^\[[^\]]{0,30}?(?:기자|일보|뉴스|통신|조선|연합|중앙|한겨레|경향)\]\s*/u, '');
  return out.trim();
}

/**
 * 리드 문장: 피드 설명에서 앞 1~2문장만 남깁니다.
 * 사진 설명·출처 표기 문장은 건너뛰고, 서술로 끝나는 문장을 고릅니다.
 * 소수점(4.1조, 3.5%)은 문장 경계로 보지 않습니다.
 */
export function leadSnippet(value, max = 200) {
  const clean = stripDateline(stripHtml(value));
  if (!clean) return '';
  const sentences = clean
    .split(/(?<=[.!?。！？…])\s+/u)
    .map((sentence) => sentence.trim())
    .filter(Boolean);
  if (!sentences.length) return '';

  const good = sentences
    .map((sentence, index) => ({ sentence, index, score: sentenceScore(sentence) }))
    .filter((entry) => entry.score >= 5)
    .sort((a, b) => a.index - b.index);

  const chosen = (good.length
    ? good
    : sentences.map((sentence, index) => ({ sentence, index })).slice(-2)
  )
    .slice(0, 2)
    .map((entry) => stripCredit(entry.sentence));

  let out = chosen.join(' ').trim();
  if (out.length > max) {
    const cut = out.slice(0, max);
    const boundary = cut.lastIndexOf(' ');
    out = `${cut.slice(0, boundary > max * 0.6 ? boundary : max).trimEnd()}…`;
  }
  return out;
}

const PHOTO_CREDIT = /(?:사진|제공|캡처|갈무리|기자단|AFP|AP통신|로이터|Reuters|Getty|연합뉴스|뉴시스)/iu;
const CAPTION_TAIL =
  /(?:최고경영자|대표이사|대표|장관|의원|교수|기자|감독|선수|시장|전 대통령|CEO|CTO|CFO)(?:\([^)]{0,12}\))?\.?$/iu;
const VERB_TAIL = /(?:다|요|죠|함|임|음|됨|았다|었다|했다|된다|이다|있다|없다|밝혔다|전했다|말했다|보인다|전망이다|것이다)\s*[.!?。…]?$/u;
const VERB_ANY = /(?:다|요|했다|된다|밝혔다|전했다|말했다|드러났다|보인다|전망이다|것이다)[.!?。…]/u;

function sentenceScore(sentence) {
  const text = String(sentence || '').trim();
  if (!text) return -100;
  let score = 0;
  if (VERB_TAIL.test(text)) score += 6;
  if (VERB_ANY.test(text)) score += 3;
  if (/^[A-Z\u00c0-\u024f]/u.test(text) && /[.!?]$/u.test(text)) score += 5;
  if (text.length >= 30) score += 3;
  if (text.length >= 50) score += 2;
  if (text.length > 220) score -= 2;
  if (PHOTO_CREDIT.test(text)) score -= VERB_ANY.test(text) ? 2 : 8;
  if (CAPTION_TAIL.test(text) && !VERB_TAIL.test(text)) score -= 6;
  if (text.length < 90 && /(?:하고 있다|하는 모습|모습이다|찍혔다|담겼다)\s*\.?$/u.test(text)) score -= 10;
  return score;
}

function stripCredit(sentence) {
  let out = String(sentence || '').trim();
  out = out.replace(/^(?:[A-Za-z가-힣0-9]{1,10}\s*)?(?:제공|사진|캡처|갈무리)(?![을를이가은는의에도와과로])\s*/u, '').trim();
  for (let i = 0; i < 3; i += 1) {
    const next = out.replace(
      /^(?:[가-힣]{0,6}\s*)?(?:AFP|AP|로이터|Reuters|Getty|연합뉴스|뉴시스|뉴스1|사진기자단|기자단|사진|제공|캡처|갈무리)\s*/iu,
      '',
    );
    if (next === out) break;
    out = next.trim();
  }
  out = out.replace(/^[^\s]{0,16}\s*(?:로고|갈무리|캡처|썸네일)\s*/u, '').trim();
  return out;
}

/** https 링크만 돌려줍니다. 그 밖의 스킴(javascript:, data:)은 빈 문자열. */
export function httpsUrl(value) {
  const raw = String(value ?? '').trim();
  if (!raw) return '';
  try {
    const url = new URL(decodeEntities(raw));
    return url.protocol === 'https:' ? url.toString() : '';
  } catch {
    return '';
  }
}

/** 중복 판정용 URL 정규화: 추적 파라미터·해시·끝 슬래시를 정리합니다. */
export function canonicalUrl(value) {
  const raw = String(value ?? '').trim();
  if (!raw) return '';
  let url;
  try {
    url = new URL(decodeEntities(raw));
  } catch {
    return '';
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return '';
  url.hash = '';
  url.hostname = url.hostname.toLowerCase();
  if ((url.protocol === 'https:' && url.port === '443') || (url.protocol === 'http:' && url.port === '80')) {
    url.port = '';
  }
  for (const key of [...url.searchParams.keys()]) {
    if (
      /^(utm_|fbclid$|gclid$|igshid$|mc_cid$|mc_eid$|at_medium$|at_campaign$|spm$|cmpid$|smid$|ncid$|yclid$|msclkid$|_hsenc$|_hsmi$)/i.test(
        key,
      )
    ) {
      url.searchParams.delete(key);
    }
  }
  if (url.pathname.length > 1) url.pathname = url.pathname.replace(/\/+$/u, '');
  return url.toString();
}

const STOPWORDS = new Set([
  // 한국어
  '그리고', '그러나', '하지만', '그런데', '또한', '및', '등', '때문', '경우', '정도', '가운데',
  '대한', '위한', '통해', '관련', '대해', '위해', '이번', '오늘', '내일', '어제', '지난',
  '올해', '작년', '내년', '지금', '가장', '모두', '다시', '아직', '이미', '사실', '계획',
  '발표', '공개', '확인', '예정', '기자', '뉴스', '속보', '단독', '종합', '사진', '영상',
  '인터뷰', '포토', '칼럼', '사설', '특파원', '무단', '전재', '배포', '금지', '제공',
  // 영어
  'the', 'a', 'an', 'of', 'to', 'in', 'on', 'for', 'and', 'or', 'with', 'at', 'by', 'from',
  'as', 'is', 'are', 'was', 'were', 'be', 'been', 'it', 'its', 'this', 'that', 'these',
  'those', 'new', 'says', 'say', 'said', 'after', 'over', 'into', 'about', 'will', 'has',
  'have', 'had', 'not', 'but', 'up', 'down', 'out', 'why', 'how', 'what', 'who', 'when',
  'where', 'his', 'her', 'their', 'our', 'your', 'you', 'we', 'they', 'he', 'she',
]);

// 한글 조사(은/는/이/가 …)를 떼어 같은 낱말로 맞춥니다.
const KOREAN_SUFFIX = /(으로서|으로써|으로|에서|에게|한테|부터|까지|보다|처럼|대로|라고|라는|이라|이며|하고|한다|했다|하는|되는|됐다|은|는|이|가|을|를|의|에|도|와|과|로|서|만|나|랑)$/u;

// 기사 제목에서 자주 쓰는 줄임말은 같은 낱말로 맞춥니다.
const SYNONYMS = Object.freeze({
  영업익: '영업이익',
  순익: '순이익',
  매출액: '매출',
  전년동기: '전년',
  금리인하: '인하',
});

const TOKEN_PATTERN =
  /[\p{Script=Hangul}]+|\p{Script=Latin}[\p{Script=Latin}\p{N}'’\-]*|\p{N}+(?:[.,]\p{N}+)*(?:[조억만천])?(?:[가-힣]{1,3})?(?:[%％]p?)?/gu;

/**
 * 제목 → 비교용 토큰 집합.
 * `4.1조`, `3.5%`, `25.2도`는 한 토큰으로 남습니다.
 */
export function tokenize(title) {
  const text = String(title ?? '').normalize('NFKC').toLowerCase();
  const raw = text.match(TOKEN_PATTERN) || [];
  const tokens = new Set();
  for (let token of raw) {
    token = token.replace(/[’']s$/u, '').replace(/[’']/gu, '');
    token = token.replace(/％/gu, '%');
    if (/^\p{N}/u.test(token)) {
      // 4.1조원 → 4.1조, 3만명 → 3만
      token = token.replace(/(원|명|개|건|곳|대)$/u, '');
    } else if (/^[\p{Script=Hangul}]+$/u.test(token) && token.length >= 3) {
      token = token.replace(KOREAN_SUFFIX, '');
    }
    if (SYNONYMS[token]) token = SYNONYMS[token];
    if (token.length < 2) continue;
    if (STOPWORDS.has(token)) continue;
    tokens.add(token);
  }
  return tokens;
}
