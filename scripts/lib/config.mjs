/**
 * 설정 파일 읽기.
 *
 *  config/news-sources.json — manmool-admin-worker 2단계와 같은 모양
 *    [ { id, name, url, category, weight, enabled, feed }, … ]
 *    { "sources": [ … ] }
 *  관리자 화면이 켜고 끈 값을 그대로 커밋하므로, 여기서도 같은 모양을 읽습니다.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';

export const DEFAULT_SITE = Object.freeze({
  title: '만물 트렌드 매거진',
  tagline: '여러 언론이 함께 다룬 이야기를 모아, 매일 아침 한 장으로',
  description: '',
  baseUrl: '',
  language: 'ko',
  timezone: 'Asia/Seoul',
  windowHours: 3,
  maxStories: 20,
  maxItemsPerSource: 25,
  maxItemsPerSnapshot: 1200,
  retentionDays: 90,
  cluster: { minSharedTokens: 2, jaccard: 0.3, overlap: 0.55 },
});

export class ConfigError extends Error {
  constructor(code, message) {
    super(message || code);
    this.name = 'ConfigError';
    this.code = code;
  }
}

export async function readJsonFile(filePath) {
  let text;
  try {
    text = await readFile(filePath, 'utf8');
  } catch {
    throw new ConfigError('file_not_found', `파일을 읽을 수 없습니다: ${filePath}`);
  }
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new ConfigError('invalid_json', `JSON 문법 오류: ${filePath} (${error.message})`);
  }
}

function toFeedUrl(value) {
  const raw = String(value ?? '').trim();
  if (!raw) return '';
  try {
    const url = new URL(raw);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : '';
  } catch {
    return '';
  }
}

/**
 * 소스 목록을 정리합니다. 잘못된 항목은 errors 에 남기고 건너뜁니다.
 * @returns {{sources:Array, errors:Array<string>}}
 */
export function normalizeSources(raw) {
  const errors = [];
  let list;
  if (Array.isArray(raw)) list = raw;
  else if (Array.isArray(raw?.sources)) list = raw.sources;
  else throw new ConfigError('invalid_shape', '소스 설정은 배열 또는 { "sources": [ … ] } 이어야 합니다');

  const seen = new Set();
  const sources = [];
  list.forEach((entry, index) => {
    if (typeof entry === 'string') {
      const feed = toFeedUrl(entry);
      if (!feed) {
        errors.push(`${index + 1}번째: 주소가 올바르지 않습니다`);
        return;
      }
      const id = `source-${index + 1}`;
      sources.push({ id, name: id, url: feed, feed, category: 'general', weight: 1, enabled: true });
      return;
    }
    if (!entry || typeof entry !== 'object') {
      errors.push(`${index + 1}번째: 객체가 아닙니다`);
      return;
    }
    const id = String(entry.id ?? entry.key ?? '').trim();
    if (!/^[A-Za-z0-9_-]{1,40}$/u.test(id)) {
      errors.push(`${index + 1}번째: id 가 없거나 형식이 잘못되었습니다`);
      return;
    }
    if (seen.has(id)) {
      errors.push(`${id}: id 가 중복되었습니다`);
      return;
    }
    const feed = toFeedUrl(entry.feed || entry.rss || entry.url);
    if (!feed) {
      errors.push(`${id}: feed 주소가 없습니다`);
      return;
    }
    const weight = Number(entry.weight);
    seen.add(id);
    sources.push({
      id,
      name: String(entry.name || id).trim().slice(0, 60) || id,
      url: String(entry.url || '').trim(),
      feed,
      category: String(entry.category || 'general').trim().slice(0, 24) || 'general',
      weight: Number.isFinite(weight) && weight > 0 ? Math.min(5, weight) : 1,
      enabled: entry.enabled === undefined ? true : Boolean(entry.enabled),
      maxItems: Number(entry.maxItems) > 0 ? Math.floor(Number(entry.maxItems)) : 0,
    });
  });

  if (!sources.length) throw new ConfigError('no_sources', '사용할 수 있는 소스가 없습니다');
  return { sources, errors };
}

export async function loadSources(configPath) {
  const raw = await readJsonFile(configPath);
  return normalizeSources(raw);
}

export async function loadSite(sitePath) {
  let raw = {};
  try {
    raw = await readJsonFile(sitePath);
  } catch (error) {
    if (error.code !== 'file_not_found') throw error;
  }
  const site = { ...DEFAULT_SITE, ...(raw && typeof raw === 'object' ? raw : {}) };
  site.cluster = { ...DEFAULT_SITE.cluster, ...(raw?.cluster || {}) };
  site.maxStories = Math.max(1, Math.min(60, Number(site.maxStories) || 20));
  site.maxItemsPerSource = Math.max(1, Math.min(100, Number(site.maxItemsPerSource) || 25));
  site.maxItemsPerSnapshot = Math.max(50, Number(site.maxItemsPerSnapshot) || 1200);
  site.retentionDays = Math.max(7, Number(site.retentionDays) || 90);
  return site;
}

export function sourcePaths(root, overrides = {}) {
  return {
    sources: overrides.sources ? path.resolve(overrides.sources) : path.join(root, 'config', 'news-sources.json'),
    site: overrides.site ? path.resolve(overrides.site) : path.join(root, 'config', 'site.json'),
  };
}
