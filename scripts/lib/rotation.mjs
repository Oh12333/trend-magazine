// 5주 순환: 기업 → 단체 → 사이트·앱 → 방송·콘텐츠 → 인물
import { diffDays, mondayOf, fridayOf, nextFriday, weekday } from './util.mjs';

export { fridayOf };

export const ORDER = ['기업', '단체', '사이트·앱', '방송·콘텐츠', '인물'];
export const ANCHOR_MONDAY = '2026-11-30'; // 0주차 = 기업

export function weekIndex(dateStr) {
  const monday = mondayOf(dateStr);
  return Math.round(diffDays(ANCHOR_MONDAY, monday) / 7);
}

export function mod(n, m) { return ((n % m) + m) % m; }

/** 그 주(월~일)의 순서 분야 */
export function categoryFor(dateStr) {
  return ORDER[mod(weekIndex(dateStr), ORDER.length)];
}

/** 주어진 기준일이 속한 주의 금요일(게시일) */
export function postFridayFor(dateStr) {
  return fridayOf(dateStr);
}

/** 오늘 이후 게시할 금요일(오늘이 금요일이면 오늘) */
export function upcomingFriday(dateStr) {
  return nextFriday(dateStr);
}

/** 게시일로부터 그 주 분야와 주차를 함께 */
export function rotationInfo(dateStr) {
  return {
    weekIndex: weekIndex(dateStr),
    category: categoryFor(dateStr),
    friday: fridayOf(dateStr),
    monday: mondayOf(dateStr),
    weekday: weekday(dateStr),
  };
}

/** 분야 순서상 다음 분야들(폴백용) */
export function fallbackCategories(startCategory, count = ORDER.length) {
  const i = ORDER.indexOf(startCategory);
  const out = [];
  for (let k = 0; k < count; k += 1) out.push(ORDER[mod(i + k, ORDER.length)]);
  return out;
}
