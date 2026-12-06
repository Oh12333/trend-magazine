// 이름 정규화·중복 판정
const SUFFIXES = [
  '주식회사', '유한회사', '합자회사', '사단법인', '재단법인', '학교법인', '의료법인', '사회복지법인',
  'co.,ltd', 'co., ltd', 'co.,ltd.', 'inc.', 'inc', 'ltd.', 'ltd', 'corp.', 'corp',
];

// 괄호로 붙인 별칭·영문 표기: "닷 (Dot)", "트리플래닛 [Tree Planet]"
const PAREN = /[（(\[{][^)）\]}]*[)）\]}]/g;

// 여러 대상이 함께 쓰는 주소는 '같은 곳' 판단 근거로 쓰지 않는다
const GENERIC_DOMAINS = new Set([
  'bcorporation.kr', 'bcorporation.net', 'blog.naver.com', 'naver.com', 'google.com',
  'youtube.com', 'instagram.com', 'facebook.com', 'blog.me', 'tistory.com', 'kakao.com',
  'daum.net', 'apple.com', 'github.io', 'modoo.at',
]);

export function normalizeName(name = '') {
  let s = String(name).toLowerCase().trim();
  s = s.replace(PAREN, ' '); // 괄호 안 별칭은 이름 판단에서 뺀다: 닷 (Dot) → 닷
  s = s.replace(/[（(]\s*주\s*[)）]/g, ' ').replace(/㈜/g, ' ');
  for (const suf of SUFFIXES) s = s.replaceAll(suf, ' ');
  s = s.replace(/[\s\-_·.,'\"“”‘’()[\]{}:;/\\]/g, '');
  return s;
}

/** 같은 대상으로 볼지 */
export function sameEntity(a, b) {
  const A = normalizeName(a);
  const B = normalizeName(b);
  if (!A || !B) return false;
  if (A === B) return true;
  if (A.length >= 4 && B.length >= 4 && (A.includes(B) || B.includes(A))) return true;
  return false;
}

/** 주소의 도메인 키(www 제거) */
export function domainKey(url = '') {
  try {
    return new URL(String(url)).hostname.replace(/^www\./i, '').toLowerCase();
  } catch { return ''; }
}

/** 같은 사이트를 쓰는지 — 여러 곳이 함께 쓰는 도메인은 제외 */
export function sameDomain(a, b) {
  const A = domainKey(a);
  const B = domainKey(b);
  if (!A || !B || A !== B) return false;
  return !GENERIC_DOMAINS.has(A);
}

/**
 * 이미 있는 대상인지 찾는다.
 * 이름 정규화·별칭(aliases)·공식 주소 도메인을 함께 본다.
 * @param {string} name
 * @param {object[]} items
 * @param {{getName?:Function, getAliases?:Function, url?:string}|Function} [opts] 함수를 주면 이름 추출기로 본다
 */
export function findDuplicate(name, items = [], opts = {}) {
  const { getName, getAliases, url } = typeof opts === 'function' ? { getName: opts } : opts;
  const nameOf = getName || ((x) => x.name);
  const aliasesOf = getAliases || ((x) => x.aliases || []);
  for (const item of items) {
    if (sameEntity(name, nameOf(item))) return item;
    for (const alias of aliasesOf(item) || []) {
      if (sameEntity(name, alias)) return item;
    }
    if (url && item.officialUrl && sameDomain(url, item.officialUrl)) return item;
  }
  return null;
}

/** 후보 id: 영문 슬러그 + 짧은 해시 (한글 이름도 안정적으로) */
export function candidateId(name) {
  const base = String(name).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 40);
  let hash = 0;
  for (const ch of String(name)) hash = (hash * 31 + ch.codePointAt(0)) % 0xffffffff;
  return `${base || 'candidate'}-${hash.toString(36).slice(0, 6)}`;
}
