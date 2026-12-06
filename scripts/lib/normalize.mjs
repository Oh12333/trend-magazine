// 이름 정규화·중복 판정
const SUFFIXES = [
  '주식회사', '유한회사', '합자회사', '사단법인', '재단법인', '학교법인', '의료법인', '사회복지법인',
  'co.,ltd', 'co., ltd', 'co.,ltd.', 'inc.', 'inc', 'ltd.', 'ltd', 'corp.', 'corp',
];

export function normalizeName(name = '') {
  let s = String(name).toLowerCase().trim();
  s = s.replace(/[（(]\s*주\s*[)）]/g, ' ').replace(/㈜/g, ' ');
  for (const suf of SUFFIXES) s = s.replaceAll(suf, ' ');
  s = s.replace(/[\s\-_·.,'"“”‘’()[\]{}:;/\\]/g, '');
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

export function findDuplicate(name, items, getName = (x) => x.name) {
  return items.find((item) => sameEntity(name, getName(item))) || null;
}

/** 후보 id: 영문 슬러그 + 짧은 해시 (한글 이름도 안정적으로) */
export function candidateId(name) {
  const base = String(name).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 40);
  let hash = 0;
  for (const ch of String(name)) hash = (hash * 31 + ch.codePointAt(0)) % 0xffffffff;
  return `${base || 'candidate'}-${hash.toString(36).slice(0, 6)}`;
}
