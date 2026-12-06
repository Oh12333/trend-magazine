// 공통 유틸: KST 날짜, 파일 입출력, 인자 파서
import { readFile, writeFile, mkdir, rename } from 'node:fs/promises';
import path from 'node:path';

export const KST = 'Asia/Seoul';

/** 오늘 날짜(YYYY-MM-DD)를 한국 시간 기준으로 돌려준다. */
export function todayKST(now = new Date()) {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: KST, year: 'numeric', month: '2-digit', day: '2-digit',
  });
  return fmt.format(now); // en-CA 는 YYYY-MM-DD
}

/** 'YYYY-MM-DD' → UTC 자정 Date (시간대 영향 없이 날짜 계산용) */
export function parseDate(dateStr) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr));
  if (!m) throw new Error(`날짜 형식이 잘못되었습니다: ${dateStr}`);
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
}

export function formatDate(date) {
  return date.toISOString().slice(0, 10);
}

export function addDays(dateStr, n) {
  const d = parseDate(dateStr);
  d.setUTCDate(d.getUTCDate() + n);
  return formatDate(d);
}

/** b - a (일수) */
export function diffDays(aStr, bStr) {
  return Math.round((parseDate(bStr) - parseDate(aStr)) / 86400000);
}

/** 0=일요일 … 6=토요일 */
export function weekday(dateStr) {
  return parseDate(dateStr).getUTCDay();
}

/** 그 주 월요일 */
export function mondayOf(dateStr) {
  const wd = weekday(dateStr);
  const delta = wd === 0 ? -6 : 1 - wd;
  return addDays(dateStr, delta);
}

/** 그 주 금요일 */
export function fridayOf(dateStr) {
  return addDays(mondayOf(dateStr), 4);
}

/** 오늘(또는 기준일) 이후 가장 가까운 금요일. 금요일이면 그날. */
export function nextFriday(fromStr) {
  const wd = weekday(fromStr);
  const delta = (5 - wd + 7) % 7;
  return addDays(fromStr, delta);
}

export function yearsBetween(fromStr, toStr) {
  return diffDays(fromStr, toStr) / 365.2425;
}

/** 파일 읽기(JSON) */
export async function readJson(file) {
  const text = await readFile(file, 'utf8');
  return JSON.parse(text);
}

/** 원자적 JSON 쓰기 */
export async function writeJson(file, value) {
  await mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp-${process.pid}`;
  await writeFile(tmp, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  await rename(tmp, file);
}

export async function writeText(file, text) {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, text, 'utf8');
}

/** --key value / --flag 파서 */
export function parseArgs(argv = process.argv.slice(2)) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (next === undefined || next.startsWith('--')) out[key] = true;
      else { out[key] = next; i += 1; }
    } else out._.push(a);
  }
  return out;
}

export function slugifyId(name) {
  return String(name)
    .toLowerCase()
    .replace(/[\s()（）[\]{}.,'"·:;/\\]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

export function pct(n) { return `${Math.round(n * 100)}%`; }
