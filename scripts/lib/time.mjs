/**
 * KST(Asia/Seoul, UTC+9 고정) 날짜·3시간 구간 도우미.
 * GitHub Actions 는 UTC 로 돌기 때문에 모든 계산은 여기서만 합니다.
 */

export const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
export const KST_TIMEZONE = 'Asia/Seoul';

function pad(value) {
  return String(value).padStart(2, '0');
}

export function toKst(date) {
  return new Date(date.getTime() + KST_OFFSET_MS);
}

export function isValidDateString(value) {
  const raw = String(value ?? '').trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/u.exec(raw);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const probe = new Date(Date.UTC(year, month - 1, day));
  return (
    probe.getUTCFullYear() === year && probe.getUTCMonth() === month - 1 && probe.getUTCDate() === day
  );
}

/** KST 기준 YYYY-MM-DD */
export function kstDateString(date = new Date()) {
  const kst = toKst(date);
  return `${kst.getUTCFullYear()}-${pad(kst.getUTCMonth() + 1)}-${pad(kst.getUTCDate())}`;
}

/** KST 기준 3시간 구간: 00, 03, …, 21 */
export function kstWindow(date = new Date()) {
  const kst = toKst(date);
  return pad(Math.floor(kst.getUTCHours() / 3) * 3);
}

/** KST 기준 HH:MM */
export function kstTimeString(date = new Date()) {
  const kst = toKst(date);
  return `${pad(kst.getUTCHours())}:${pad(kst.getUTCMinutes())}`;
}

/** `2026-12-05T09:12:00+09:00` — 사람이 읽고 스냅샷에 남기는 시각 */
export function kstIsoString(date = new Date()) {
  const kst = toKst(date);
  return `${kst.getUTCFullYear()}-${pad(kst.getUTCMonth() + 1)}-${pad(kst.getUTCDate())}T${pad(
    kst.getUTCHours(),
  )}:${pad(kst.getUTCMinutes())}:${pad(kst.getUTCSeconds())}+09:00`;
}

/** 해당 날짜·구간의 시작 시각(ISO, +09:00) */
export function kstWindowStart(dateString, window = '00') {
  return `${dateString}T${pad(window)}:00:00+09:00`;
}

/** 날짜 더하기 (KST 달력 기준) */
export function shiftDate(dateString, days) {
  const base = new Date(`${dateString}T00:00:00+09:00`);
  if (Number.isNaN(base.getTime())) return dateString;
  return kstDateString(new Date(base.getTime() + days * 86_400_000));
}

export function yesterdayKst(now = new Date()) {
  return shiftDate(kstDateString(now), -1);
}

/** `HH` 형태의 구간 값을 검증합니다. */
export function isValidWindow(value) {
  return /^(00|03|06|09|12|15|18|21)$/u.test(String(value ?? ''));
}

export const WINDOWS = Object.freeze(['00', '03', '06', '09', '12', '15', '18', '21']);

export function sortWindows(windows) {
  return [...new Set(windows.filter(isValidWindow))].sort((a, b) => Number(a) - Number(b));
}

/** workflow_dispatch 입력 또는 인자 → 발행 날짜. 비어 있으면 어제 KST. */
export function resolvePublishDate(input, now = new Date()) {
  const raw = String(input ?? '').trim();
  if (raw) {
    if (!isValidDateString(raw)) return { ok: false, error: 'invalid_date', date: raw };
    return { ok: true, date: raw, source: 'input' };
  }
  return { ok: true, date: yesterdayKst(now), source: 'yesterday' };
}

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

/** 2026-12-06 → 2026년 12월 6일 (일) */
export function formatKoreanDate(dateString) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/u.exec(String(dateString ?? ''));
  if (!match) return String(dateString ?? '');
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return `${year}년 ${month}월 ${day}일 (${WEEKDAYS[weekday]})`;
}
