// 의존성 없는 HTTP GET. 한국 공공 사이트의 EUC-KR 응답까지 처리한다.
const DEFAULT_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0 Safari/537.36';
const MAX_BYTES = 2 * 1024 * 1024;

function charsetFrom(contentType = '', head = '') {
  const fromHeader = /charset=([\w-]+)/i.exec(contentType);
  if (fromHeader) return fromHeader[1].toLowerCase();
  const meta = /<meta[^>]+charset=["']?([\w-]+)/i.exec(head);
  if (meta) return meta[1].toLowerCase();
  return 'utf-8';
}

function decode(buffer, contentType) {
  const head = Buffer.from(buffer).subarray(0, 2048).toString('latin1');
  let cs = charsetFrom(contentType, head);
  if (cs === 'euc-kr' || cs === 'ks_c_5601-1987' || cs === 'cp949') cs = 'euc-kr';
  try {
    return new TextDecoder(cs, { fatal: false }).decode(buffer);
  } catch {
    return new TextDecoder('utf-8', { fatal: false }).decode(buffer);
  }
}

/**
 * 페이지를 가져온다. 실패해도 던지지 않고 결과 객체로 돌려준다.
 * @returns {Promise<{ok:boolean,status:number,url:string,finalUrl:string,title:string,text:string,error?:string,elapsedMs:number,contentType:string}>}
 */
export async function fetchPage(url, { timeoutMs = 15000, headers = {}, method = 'GET' } = {}) {
  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method,
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'user-agent': DEFAULT_UA,
        'accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'accept-language': 'ko-KR,ko;q=0.9,en;q=0.5',
        ...headers,
      },
    });
    const contentType = res.headers.get('content-type') || '';
    const buf = Buffer.from(await res.arrayBuffer());
    const sliced = buf.byteLength > MAX_BYTES ? buf.subarray(0, MAX_BYTES) : buf;
    const text = /text|html|json|xml/.test(contentType) || contentType === ''
      ? decode(sliced, contentType)
      : '';
    return {
      ok: res.ok,
      status: res.status,
      url,
      finalUrl: res.url || url,
      title: '',
      text,
      contentType,
      elapsedMs: Date.now() - started,
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      url,
      finalUrl: url,
      title: '',
      text: '',
      contentType: '',
      error: err.name === 'AbortError' ? `timeout ${timeoutMs}ms` : String(err.message || err),
      elapsedMs: Date.now() - started,
    };
  } finally {
    clearTimeout(timer);
  }
}

/** 여러 URL을 순서대로, 같은 호스트는 간격을 두고 확인한다. */
export async function checkUrls(entries, { timeoutMs = 12000, gapMs = 400, onResult } = {}) {
  const results = [];
  const lastHit = new Map();
  for (const entry of entries) {
    const url = typeof entry === 'string' ? entry : entry.url;
    const id = typeof entry === 'string' ? url : entry.id;
    let host = '';
    try { host = new URL(url).host; } catch { /* ignore */ }
    const last = lastHit.get(host) || 0;
    const wait = gapMs - (Date.now() - last);
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    const res = await fetchPage(url, { timeoutMs });
    lastHit.set(host, Date.now());
    const row = { id, url, ok: res.ok, status: res.status, finalUrl: res.finalUrl, error: res.error, elapsedMs: res.elapsedMs };
    results.push(row);
    if (onResult) onResult(row);
  }
  return results;
}
