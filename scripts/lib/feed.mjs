/**
 * RSS 2.0 · Atom · RSS 1.0 피드 읽기와 소스 수집.
 *
 *  · 인코딩(UTF-8 / EUC-KR) 자동 판별
 *  · CDATA·엔티티·숨은 HTML 처리
 *  · 소스 하나가 실패해도 나머지는 계속 (전체 실행을 죽이지 않음)
 */
import { createHash } from 'node:crypto';
import { canonicalUrl, leadSnippet, normalizeTitle } from './text.mjs';
import { elementChildren, firstChild, nodeText, parseXml, textOf } from './xml.mjs';

export class FeedParseError extends Error {
  constructor(code, message = '') {
    super(message || code);
    this.name = 'FeedParseError';
    this.code = code;
  }
}

export class SourceError extends Error {
  constructor(code, message = '') {
    super(message || code);
    this.name = 'SourceError';
    this.code = code;
  }
}

const MAX_FEED_BYTES = 8 * 1024 * 1024;

export function itemKey(record) {
  const seed = record.url || `${record.sourceId || ''}\u0000${record.title || ''}`;
  return createHash('sha1').update(seed).digest('hex').slice(0, 16);
}

/** Content-Type · XML 선언으로 인코딩을 고릅니다. */
export function decodeBuffer(buffer, contentType = '') {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const head = new TextDecoder('utf-8', { fatal: false }).decode(bytes.slice(0, 400));
  const fromHeader = /charset\s*=\s*["']?([\w-]+)/i.exec(contentType)?.[1] || '';
  const fromXml = /<\?xml[^>]*encoding\s*=\s*["']([\w-]+)["']/i.exec(head)?.[1] || '';
  let charset = (fromHeader || fromXml || 'utf-8').toLowerCase();
  if (charset === 'utf8') charset = 'utf-8';
  if (['euc-kr', 'euckr', 'ks_c_5601-1987', 'ksc5601', 'cp949', 'windows-949'].includes(charset)) {
    charset = 'euc-kr';
  }
  try {
    return new TextDecoder(charset, { fatal: false }).decode(bytes);
  } catch {
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  }
}

export function parseDate(value) {
  let raw = String(value ?? '').trim();
  if (!raw) return null;
  // 시간대가 없는 한국 매체 표기(2026-12-05 18:36:44)는 KST 로 읽습니다.
  if (/^\d{4}-\d{2}-\d{2}$/u.test(raw)) raw = `${raw}T00:00:00+09:00`;
  else if (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2})?$/u.test(raw)) {
    raw = `${raw.replace(' ', 'T')}+09:00`;
  }
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
}

function pickAtomLink(node) {
  const links = elementChildren(node, 'link');
  if (!links.length) return '';
  const candidates = links
    .map((link) => ({
      href: link.attrs.href || '',
      rel: String(link.attrs.rel || 'alternate').toLowerCase(),
      type: String(link.attrs.type || '').toLowerCase(),
    }))
    .filter((link) => link.href && (link.rel === 'alternate' || link.rel === ''));
  const html = candidates.find((link) => link.type.includes('html'));
  const chosen = html || candidates[0];
  if (chosen) return chosen.href;
  const textLink = links.map((link) => nodeText(link).trim()).find((href) => href.startsWith('http'));
  return textLink || '';
}

function readItem(node) {
  const title = normalizeTitle(textOf(node, 'title'));
  const linkText = nodeText(firstChild(node, 'link') || null).trim();
  const linkRaw = linkText || pickAtomLink(node);
  const guidRaw = textOf(node, 'guid') || textOf(node, 'id');
  const url = canonicalUrl(linkRaw) || canonicalUrl(guidRaw);
  const summaryRaw =
    textOf(node, 'description') ||
    textOf(node, 'encoded') ||
    textOf(node, 'summary') ||
    textOf(node, 'content');
  const publishedRaw =
    textOf(node, 'pubdate') ||
    textOf(node, 'published') ||
    textOf(node, 'updated') ||
    textOf(node, 'date');
  const categories = elementChildren(node, 'category')
    .map((category) => String(category.attrs.term || nodeText(category)).trim())
    .filter(Boolean)
    .slice(0, 6);
  return {
    title,
    url,
    guid: String(guidRaw || '').trim(),
    summaryRaw,
    publishedAt: parseDate(publishedRaw),
    categories,
  };
}

/**
 * 피드 문자열 → {title, format, items}
 * 읽을 수 없으면 FeedParseError 를 던집니다.
 */
export function parseFeed(xmlText) {
  if (!String(xmlText || '').trim()) throw new FeedParseError('empty_feed');
  const doc = parseXml(xmlText);
  const root = doc.children.find((child) => child.type === 'element');
  if (!root) throw new FeedParseError('empty_document');

  const rootName = root.localName;
  let container = root;
  let itemName = 'entry';
  let format = 'atom';

  if (rootName === 'rss') {
    container = firstChild(root, 'channel') || root;
    itemName = 'item';
    format = 'rss';
  } else if (rootName === 'rdf') {
    itemName = 'item';
    format = 'rss';
  } else if (rootName !== 'feed') {
    if (rootName === 'html') {
      throw new FeedParseError('html_not_feed', 'HTML 페이지가 돌아왔습니다 (피드 주소 확인)');
    }
    throw new FeedParseError('unknown_root', `알 수 없는 피드 형식: <${root.name}>`);
  }

  const items = elementChildren(container, itemName)
    .map(readItem)
    .filter((item) => item.title && item.url);
  if (!items.length) throw new FeedParseError('no_items', '제목과 링크가 있는 기사가 없습니다');

  const title = normalizeTitle(textOf(container, 'title') || textOf(root, 'title'), 120);
  return { title, format, items };
}

function isRetryable(code) {
  return ['network_error', 'timeout', 'http_429', 'http_500', 'http_502', 'http_503', 'http_504'].includes(code);
}

async function fetchOnce(url, { fetchImpl, timeoutMs, userAgent }) {
  const signal = AbortSignal.timeout(timeoutMs);
  let response;
  try {
    response = await fetchImpl(url, {
      redirect: 'follow',
      signal,
      headers: {
        'User-Agent': userAgent,
        Accept:
          'application/rss+xml, application/atom+xml, application/xml;q=0.9, text/xml;q=0.8, */*;q=0.5',
        'Accept-Language': 'ko-KR,ko;q=0.9,en;q=0.7',
      },
    });
  } catch (error) {
    const name = error?.name || '';
    if (name === 'TimeoutError' || name === 'AbortError') {
      throw new SourceError('timeout', `응답이 ${timeoutMs}ms 안에 오지 않았습니다`);
    }
    throw new SourceError('network_error', String(error?.message || error));
  }

  if (!response.ok) throw new SourceError(`http_${response.status}`, `HTTP ${response.status}`);
  const contentType = response.headers?.get?.('content-type') || '';
  const buffer = new Uint8Array(await response.arrayBuffer());
  if (buffer.byteLength > MAX_FEED_BYTES) {
    throw new SourceError('too_large', `${buffer.byteLength}바이트 (최대 ${MAX_FEED_BYTES})`);
  }
  return { text: decodeBuffer(buffer, contentType), contentType, bytes: buffer.byteLength };
}

/** 피드 하나 가져오기. 실패하면 {ok:false, error, message} 로 돌려줍니다. */
export async function fetchFeed(source, options = {}) {
  const {
    fetchImpl = globalThis.fetch,
    timeoutMs = 15000,
    retries = 1,
    retryDelayMs = 600,
    userAgent = 'TrendMagazineBot/1.0 (+https://github.com/Oh12333/trend-magazine)',
  } = options;
  const url = source.feed || source.url;
  const started = Date.now();
  let lastError = null;

  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      const { text, contentType, bytes } = await fetchOnce(url, { fetchImpl, timeoutMs, userAgent });
      const parsed = parseFeed(text);
      return {
        ok: true,
        items: parsed.items,
        feedTitle: parsed.title,
        bytes,
        contentType,
        ms: Date.now() - started,
        attempts: attempt + 1,
      };
    } catch (error) {
      const code = error instanceof SourceError ? error.code : error?.code || 'parse_error';
      lastError = { code, message: String(error?.message || error) };
      if (attempt >= retries || !isRetryable(code)) break;
      await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
    }
  }

  return {
    ok: false,
    error: lastError?.code || 'unknown_error',
    message: lastError?.message || '',
    ms: Date.now() - started,
  };
}

export function toSnapshotItem(record, source) {
  return {
    id: itemKey({ ...record, sourceId: source.id }),
    title: record.title,
    url: record.url,
    sourceId: source.id,
    sourceName: source.name,
    category: source.category || 'general',
    weight: Number(source.weight) || 1,
    publishedAt: record.publishedAt,
    summary: leadSnippet(record.summaryRaw, 240),
  };
}

/** 여러 작업을 동시에(최대 limit) 처리하고 순서를 지킵니다. */
export async function mapLimit(items, limit, worker) {
  const results = new Array(items.length);
  let cursor = 0;
  const size = Math.max(1, Math.min(limit, items.length));
  const runners = Array.from({ length: size }, async () => {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      results[index] = await worker(items[index], index);
    }
  });
  await Promise.all(runners);
  return results;
}

/**
 * 소스 목록을 돌며 기사를 모읍니다.
 * 하나가 실패해도 나머지는 그대로 모으고, 결과에 실패 이유를 남깁니다.
 */
export async function collectSources(sources, options = {}) {
  const {
    fetchImpl = globalThis.fetch,
    fixtures = null,
    timeoutMs = 15000,
    maxItems = 25,
    concurrency = 4,
    retries = 1,
    log = () => {},
  } = options;

  const fetched = await mapLimit(sources, concurrency, async (source) => {
    let result;
    if (fixtures) {
      if (!Object.hasOwn(fixtures, source.id)) {
        result = { ok: false, error: 'fixture_missing', message: '준비된 예시 피드가 없습니다', ms: 0 };
      } else {
        try {
          result = { ok: true, ...parseFeed(fixtures[source.id]), ms: 0, bytes: 0 };
        } catch (error) {
          result = {
            ok: false,
            error: error?.code || 'parse_error',
            message: String(error?.message || error),
            ms: 0,
          };
        }
      }
    } else {
      result = await fetchFeed(source, { fetchImpl, timeoutMs, retries });
    }

    const items = [];
    if (result.ok) {
      const seen = new Set();
      for (const record of result.items.slice(0, maxItems)) {
        const item = toSnapshotItem(record, source);
        if (!item.url || !item.title || seen.has(item.id)) continue;
        seen.add(item.id);
        items.push(item);
      }
      log(`  ✓ ${source.name} — ${items.length}건 · ${result.ms}ms`);
      return {
        result: {
          sourceId: source.id,
          name: source.name,
          ok: true,
          items: items.length,
          error: '',
          ms: result.ms,
          fetchedAt: new Date().toISOString(),
        },
        items,
      };
    }

    log(`  ✗ ${source.name} — ${result.error}${result.message ? ` (${result.message})` : ''}`);
    return {
      result: {
        sourceId: source.id,
        name: source.name,
        ok: false,
        items: 0,
        error: result.error,
        message: result.message || '',
        ms: result.ms || 0,
        fetchedAt: new Date().toISOString(),
      },
      items: [],
    };
  });

  return {
    results: fetched.map((entry) => entry.result),
    items: fetched.flatMap((entry) => entry.items),
    okCount: fetched.filter((entry) => entry.result.ok).length,
    failCount: fetched.filter((entry) => !entry.result.ok).length,
  };
}
