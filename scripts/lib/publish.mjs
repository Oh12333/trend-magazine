// 게시한 대상을 published.json 에 기록한다.
import { findDuplicate } from './normalize.mjs';

export function toPublishedEntry(candidate, { slug, category, publishedAt, catalog }) {
  return {
    slug,
    name: candidate.name,
    category,
    officialUrl: candidate.officialUrl || '',
    publishedAt,
    status: 'active',
    sourceNote: 'generate-post --publish',
    evidence: (candidate.evidence || []).map((ev) => ({
      sourceId: ev.sourceId,
      type: ev.type || catalog?.sourceFor(ev.sourceId)?.type || '수상',
      tier: ev.tier || catalog?.sourceFor(ev.sourceId)?.tier || null,
      status: ev.status || 'valid',
      ...(ev.awardedAt ? { awardedAt: ev.awardedAt } : {}),
      ...(ev.expiresAt ? { expiresAt: ev.expiresAt } : {}),
      note: ev.displayName || '',
    })),
  };
}

/** 같은 슬러그나 같은 이름이 이미 있으면 추가하지 않는다. */
export function addToPublished(items, entry) {
  if (items.some((i) => i.slug === entry.slug)) return { items, added: false, reason: '같은 슬러그가 이미 있음' };
  if (findDuplicate(entry.name, items)) return { items, added: false, reason: '같은 대상이 이미 소개됨' };
  return { items: [...items, entry], added: true };
}
