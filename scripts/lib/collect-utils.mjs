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

/** 메뉴·안내·약관처럼 후보가 아닌 링크 글자 (앞뒤 공백 제거 후 비교) */
export const MENU_LABELS = [
  '본문 바로가기', '본문바로가기', '바로가기', '메뉴', '전체메뉴', '전체 메뉴', '사이트맵',
  '로그인', '로그아웃', '회원가입', '마이페이지', '아이디 찾기', '비밀번호 찾기', '정보수정',
  '자주 묻는 질문', '자주묻는질문', 'FAQ', 'Q&A', '묻고답하기', '글쓰기', '글쓰기 목록',
  '개인정보처리방침', '개인정보 처리방침', '이용약관', '이용 약관', '저작권', '저작권정책',
  '다음', '이전', '처음', '끝', '목록', '더보기', '위로', '맨위로', '검색', '닫기', '열기',
  '홈', 'HOME', 'TOP', 'English', 'ENG', 'KOR', '언어설정', '사이트 정보', '오시는 길',
];
const MENU_KEYS = new Set(MENU_LABELS.map((s) => s.toLowerCase().replace(/\s+/g, '')));

// 주소에 이런 조각이 들어 있으면 후보 페이지가 아니라 사이트 기능이다
const BOILERPLATE_PATH = /(^|\/)(login|logout|signin|sign-in|signup|sign-up|join|register|mypage|my-page|faq|policy|privacy|terms|sitemap|search)([/.?]|$)/i;
// 하단·공통 영역 경로
const BOILERPLATE_PATH_2 = /\/(common|footer|header|gnb|lnb|nav|navigation)\//i;

function pathOf(href) {
  try { return new URL(href).pathname + new URL(href).search; } catch { return ''; }
}

/** 주소가 페이지 안의 위치(앵커)만 가리키는지 */
export function isAnchorOnly(href = '', baseUrl = '') {
  const raw = String(href).trim();
  if (!raw || raw === '#' || /^#/.test(raw)) return true;
  if (/^javascript:/i.test(raw) || /^mailto:/i.test(raw)) return true;
  try {
    const u = new URL(raw);
    const hash = u.hash && u.hash !== '#';
    if (!hash) {
      // 같은 문서를 다시 가리키는 링크(#만 붙은 경우 포함)
      if (!baseUrl) return false;
      const b = new URL(baseUrl);
      return u.origin === b.origin && u.pathname === b.pathname && u.search === b.search;
    }
    if (!baseUrl || u.hash.length <= 1) return false;
    const b = new URL(baseUrl);
    if (u.origin !== b.origin || u.pathname !== b.pathname) return false;
    if (u.search !== b.search) return false;
    return true; // 같은 문서 + #앵커 = 페이지 안 이동
  } catch { return false; }
}

/** 수집에서 빼야 하는 메뉴·바로가기·로그인·약관 링크인지 */
export function isMenuOrBoilerplate(href = '', label = '', { baseUrl = '' } = {}) {
  const text = cleanLabel(label);
  const key = text.toLowerCase().replace(/\s+/g, '');
  if (!key) return true;
  if (MENU_KEYS.has(key)) return true;
  if (/^(바로가기|더보기|목록보기|맨위로|위로가기)$/.test(key)) return true;
  if (/(바로가기|더보기|맨위로)$/.test(key) && key.length <= 12) return true;
  // 화면에 그대로 찍힌 자바스크립트 템플릿 조각
  if (/['"]\s*\+\s*[A-Za-z_$][\w$]*\s*\+\s*['"]/.test(text)) return true;
  if (text.includes('${') && text.includes('}')) return true;
  if (/^[#*ㆍ·…\-\s]+$/.test(text)) return true;
  if (isAnchorOnly(href, baseUrl)) return true;
  const p = pathOf(href);
  if (p && (BOILERPLATE_PATH.test(p) || BOILERPLATE_PATH_2.test(p))) return true;
  return false;
}

export function looksLikeItem(label = '', { minLength = 2 } = {}) {
  if (!label || label.length < minLength || label.length > 80) return false;
  const key = String(label).toLowerCase().replace(/\s+/g, '');
  if (MENU_KEYS.has(key)) return false;
  if (/^(더보기|이전|다음|목록|처음|끝|로그인|회원가입|전체메뉴|바로가기|홈|TOP|English|ENG|사이트맵|개인정보처리방침|이용약관)$/i.test(label)) return false;
  if (/^(20\d{2}[.\-년])/.test(label) && label.length < 12) return false;
  // 메뉴·안내 링크는 후보가 아니다
  if (/(소개|안내|응모방법|이용방법|처리절차|조직도|인사말)$/.test(label) && label.length <= 24) return false;
  return true;
}

/**
 * 수집 대상 링크를 고른다. 메뉴·바로가기·로그인·약관 링크를 먼저 걷어낸 뒤에
 * maxItems 를 적용한다(메뉴 링크가 목록 상한을 잡아먹지 않도록).
 * @param {{href:string,label?:string,name?:string}[]} links
 */
export function selectCollectItems(links = [], { baseUrl = '', maxItems = 30, minLabelLength = 2 } = {}) {
  const kept = [];
  let filtered = 0;
  for (const link of links) {
    const label = cleanLabel(link.label ?? link.name ?? '');
    if (!looksLikeItem(label, { minLength: minLabelLength })) { filtered += 1; continue; }
    if (isMenuOrBoilerplate(link.href, label, { baseUrl })) { filtered += 1; continue; }
    kept.push({ ...link, label, name: link.name ? cleanLabel(link.name) : label });
    if (kept.length >= maxItems) break;
  }
  return { items: kept, filtered };
}

/** '유효 중'·'1년 이내'·'3년 이내'·'만료·3년 넘음' 으로 정규화 */
export function normalizeRecency(value = '') {
  if (/만료|넘|초과/.test(value)) return '만료·3년 넘음';
  if (/유효|유효기간/.test(value)) return '유효 중';
  if (/1\s*년|일년|최근\s*1/.test(value)) return '1년 이내';
  if (/3\s*년/.test(value)) return '3년 이내';
  return '';
}
