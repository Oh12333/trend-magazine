// 운영자 크로스 체크용 링크 생성 (뉴스 3년·공시)
import { addDays } from './util.mjs';

export function threeYearWindow(asOf) {
  return { from: addDays(asOf, -365 * 3), to: asOf };
}

export function naverNews(name, { asOf, from, to } = {}) {
  const w = from && to ? { from, to } : threeYearWindow(asOf);
  const q = encodeURIComponent(name);
  const ds = w.from.replace(/-/g, '.');
  const de = w.to.replace(/-/g, '.');
  return `https://search.naver.com/search.naver?where=news&query=${q}&pd=3&ds=${ds}&de=${de}&sort=1`;
}

export function googleNews(name, { asOf, from } = {}) {
  const start = from || threeYearWindow(asOf).from;
  const q = encodeURIComponent(`"${name}" after:${start}`);
  return `https://news.google.com/search?q=${q}&hl=ko&gl=KR&ceid=KR:ko`;
}

export function bigKinds(name) {
  return `https://www.bigkinds.or.kr/v2/news/search.do?searchKeyword=${encodeURIComponent(name)}`;
}

export function dart(name) {
  return `https://dart.fss.or.kr/dsab007/main.do?option=corp&textCrpNm=${encodeURIComponent(name)}`;
}

export function ntsPublicInterest(name) {
  return `https://www.nts.go.kr/nts/cm/cntnts/cntntsView.do?mi=2461&cntntsId=8285&searchKeyword=${encodeURIComponent(name)}`;
}

export function guideStarSearch(name) {
  return `https://www.guidestar.or.kr/web/search?keyword=${encodeURIComponent(name)}`;
}

/** 후보 하나에 대한 체크 링크 묶음 */
export function checkLinks(candidate, { asOf = candidate.verifiedDate || candidate.asOf } = {}) {
  const name = candidate.name;
  return [
    { key: 'naver', label: '네이버 뉴스(3년)', url: naverNews(name, { asOf }) },
    { key: 'google', label: '구글 뉴스(3년)', url: googleNews(name, { asOf }) },
    { key: 'bigkinds', label: '빅카인즈', url: bigKinds(name) },
    { key: 'dart', label: 'DART 공시', url: dart(name) },
    { key: 'nts', label: '국세청 공익법인 공시', url: ntsPublicInterest(name) },
    { key: 'guidestar', label: '가이드스타 평가 검색', url: guideStarSearch(name) },
    { key: 'official', label: '공식 홈페이지', url: candidate.officialUrl || '' },
  ];
}

export function renderCheckLinks(candidate, opts) {
  return checkLinks(candidate, opts)
    .filter((l) => l.url)
    .map((l) => `- [${l.label}](${l.url})`)
    .join('\n');
}

export const DISCLAIMER = '선정 시점 기준의 추천이며, 해당 대상을 보증하지 않습니다.';
export const FIGURE_NOTICE = '빛나는 이웃은 개인의 사생활을 지키기 위해, 스스로 공개 활동을 하는 공인만 소개합니다.';
export const REMOVAL_NOTICE = '운영 기준에 따라 소개를 마쳤습니다';

/** "확인된 ~ 없음" 표현 만들기 (단정 금지) */
export function confirmedNone(subject) {
  return `확인된 ${subject} 없음`;
}
