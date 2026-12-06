import { inflateRawSync } from 'node:zlib';

/**
 * 테스트용 최소 ZIP 읽기 — lib/sheet.mjs 의 zipStore 결과를 푼다.
 * @returns {Map<string,string>} 파일 이름 → UTF-8 본문
 */
export function unzipEntries(buf) {
  const out = new Map();
  let offset = 0;
  while (offset + 30 <= buf.length) {
    if (buf.readUInt32LE(offset) !== 0x04034b50) break;
    const method = buf.readUInt16LE(offset + 8);
    const compSize = buf.readUInt32LE(offset + 18);
    const nameLen = buf.readUInt16LE(offset + 26);
    const extraLen = buf.readUInt16LE(offset + 28);
    const name = buf.subarray(offset + 30, offset + 30 + nameLen).toString('utf8');
    const dataStart = offset + 30 + nameLen + extraLen;
    const data = buf.subarray(dataStart, dataStart + compSize);
    const raw = method === 0 ? data : method === 8 ? inflateRawSync(data) : null;
    if (!raw) throw new Error(`압축 방식 미지원: ${name} (method=${method})`);
    out.set(name, raw.toString('utf8'));
    offset = dataStart + compSize;
  }
  return out;
}
