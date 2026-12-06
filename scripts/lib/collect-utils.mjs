// 수집 스크립트의 순수 함수들 (테스트 가능하게 분리)
export function dueNow(source, today) {
  if (source.schedule === 'always' || source.schedule === 'monthly') return true;
  const month = Number(today.slice(5, 7));
  if (source.schedule === 'annual') return !source.months || source.months.includes(month);
  if (source.schedule === 'quarterly') return [1, 4, 7, 10].includes(month);
  return false;
}

export function cleanLabel(label = '') {
  return String(label)
    .replace(/^(새글|NEW|공지|보도자료)\s*/i, '')
    .replace(/\s*(조회수?\s*:?\s*[\d,]+)$/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function looksLikeItem(label = '') {
  if (!label || label.length < 2 || label.length > 80) return false;
  if (/^(더보기|이전|다음|목록|처음|끝|로그인|회원가입|전체메뉴|바로가기|홈|TOP|English|ENG|사이트맵|개인정보처리방침)$/i.test(label)) return false;
  if (/^(20\d{2}[.\-년])/.test(label) && label.length < 12) return false;
  // 메뉴·안내 링크는 후보가 아니다
  if (/(소개|안내|응모방법|이용방법|처리절차|조직도|인사말)$/.test(label) && label.length <= 24) return false;
  return true;
}

/** '유효 중'·'1년 이내'·'3년 이내'·'만료·3년 넘음' 으로 정규화 */
export function normalizeRecency(value = '') {
  if (/만료|넘|초과/.test(value)) return '만료·3년 넘음';
  if (/유효|유효기간/.test(value)) return '유효 중';
  if (/1\s*년|일년|최근\s*1/.test(value)) return '1년 이내';
  if (/3\s*년/.test(value)) return '3년 이내';
  return '';
}
