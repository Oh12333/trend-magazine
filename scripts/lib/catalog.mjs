// sources.json 로더와 등급/규칙 접근
import { readJson } from './util.mjs';

let cached = null;

export async function loadCatalog(file = 'data/sources.json') {
  if (cached && cached.file === file) return cached.catalog;
  const raw = await readJson(file);
  const byId = new Map(raw.sources.map((s) => [s.id, s]));
  const byName = new Map(raw.sources.map((s) => [normalizeSourceName(s.name), s]));
  const catalog = {
    ...raw,
    byId,
    byName,
    tierPoints(tier) {
      const t = raw.tiers[String(tier)];
      if (!t) throw new Error(`알 수 없는 등급: ${tier}`);
      return t.points;
    },
    sourceFor(ref) {
      if (!ref) return null;
      return byId.get(ref) || byName.get(normalizeSourceName(ref)) || null;
    },
    categories() { return [...raw.rotation]; },
  };
  cached = { file, catalog };
  return catalog;
}

export function normalizeSourceName(name = '') {
  return String(name).replace(/\s+/g, ' ').trim().toLowerCase();
}

/** 테스트에서 캐시를 비울 때 */
export function resetCatalogCache() { cached = null; }
