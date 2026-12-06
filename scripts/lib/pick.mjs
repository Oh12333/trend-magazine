// 주간 선정 로직 (pick-weekly 와 generate-post 가 함께 쓴다)
import { judge } from './judgment.mjs';
import { fallbackCategories } from './rotation.mjs';
import { findDuplicate } from './normalize.mjs';

export function isPublished(candidate, published) {
  return Boolean(findDuplicate(candidate.name, published));
}

/**
 * 그 주 분야에서 '후보' 판정 중 최고 점수를 고른다. 없으면 다음 분야로 넘어간다.
 * @returns {{pick:object|null, tried:object[], alternates:object[]}}
 */
export function pickForWeek({ candidates, published = [], catalog, category, asOf }) {
  const tried = [];
  const order = fallbackCategories(category, 5);
  for (const cat of order) {
    const pool = candidates.filter((c) => c.category === cat && !isPublished(c, published));
    const judged = pool
      .map((c) => ({ candidate: c, ...judge(c, catalog, { asOf }) }))
      .filter((x) => x.verdict === '후보')
      .sort((a, b) => {
        if (b.scoreReturn.total !== a.scoreReturn.total) return b.scoreReturn.total - a.scoreReturn.total;
        const t = Number(Boolean(b.candidate.timely)) - Number(Boolean(a.candidate.timely));
        if (t !== 0) return t;
        const d = String(b.candidate.verifiedDate || '').localeCompare(String(a.candidate.verifiedDate || ''));
        if (d !== 0) return d;
        return String(a.candidate.name).localeCompare(String(b.candidate.name), 'ko');
      });
    tried.push({ category: cat, pool: pool.length, eligible: judged.length });
    if (judged.length) {
      return {
        pick: { ...judged[0], requestedCategory: category, category: cat },
        alternates: judged.slice(1, 4),
        tried,
      };
    }
  }
  return { pick: null, alternates: [], tried };
}
