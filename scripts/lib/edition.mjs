/**
 * 기사 묶기(클러스터링)와 순위 계산.
 *
 *  · 제목 토큰의 자카드 유사도 / 겹침 비율로 같은 사건을 묶습니다.
 *  · 4.1조, 3.5% 같은 소수는 토큰화 단계에서 쪼개지지 않습니다.
 *  · 점수 = 매체 수 × 10 + 등장 구간 수 × 6 + 매체 가중치 합 × 4 + 보강 폭
 */
import { httpsUrl, tokenize } from './text.mjs';

export const DEFAULT_CLUSTER_OPTIONS = Object.freeze({
  minSharedTokens: 2,
  jaccard: 0.3,
  overlap: 0.55,
});

export function similarity(left, right) {
  if (!left?.size || !right?.size) return { shared: 0, jaccard: 0, overlap: 0 };
  const [small, large] = left.size <= right.size ? [left, right] : [right, left];
  let shared = 0;
  for (const token of small) if (large.has(token)) shared += 1;
  const union = left.size + right.size - shared;
  return { shared, jaccard: union ? shared / union : 0, overlap: shared / small.size };
}

function prepare(items) {
  return items
    .filter((item) => item && item.title)
    .map((item) => ({
      item,
      tokens: tokenize(item.title),
      weight: Number(item.weight) || 1,
      windows: new Set(Array.isArray(item.windows) ? item.windows : []),
    }))
    .filter((entry) => entry.tokens.size >= 1);
}

/**
 * @returns {Array<{members:Array, tokens:Set<string>, sources:Set<string>}>}
 */
export function clusterItems(items, options = {}) {
  const { minSharedTokens, jaccard, overlap } = { ...DEFAULT_CLUSTER_OPTIONS, ...options };
  const prepared = prepare(items).sort((a, b) => {
    if (b.weight !== a.weight) return b.weight - a.weight;
    if (b.windows.size !== a.windows.size) return b.windows.size - a.windows.size;
    return String(a.item.id).localeCompare(String(b.item.id));
  });

  const clusters = [];
  for (const entry of prepared) {
    let best = null;
    let bestScore = -1;
    let bestShared = 0;
    for (const cluster of clusters) {
      const score = similarity(cluster.tokens, entry.tokens);
      if (score.shared < minSharedTokens) continue;
      if (score.jaccard < jaccard && score.overlap < overlap) continue;
      const rank = score.jaccard + score.overlap;
      if (rank > bestScore) {
        best = cluster;
        bestScore = rank;
        bestShared = score.shared;
      }
    }
    if (best && bestShared >= minSharedTokens) {
      best.members.push(entry.item);
      best.sources.add(entry.item.sourceId || '');
      for (const token of entry.tokens) best.tokens.add(token);
    } else {
      clusters.push({
        members: [entry.item],
        tokens: new Set(entry.tokens),
        sources: new Set([entry.item.sourceId || '']),
      });
    }
  }
  return clusters;
}

const CATEGORY_ORDER = ['general', 'politics', 'economy', 'tech', 'world', 'sports', 'culture'];

function pickRepresentative(members) {
  return [...members].sort((a, b) => {
    const weightDiff = (Number(b.weight) || 1) - (Number(a.weight) || 1);
    if (weightDiff !== 0) return weightDiff;
    const windowDiff = (b.windows?.length || 0) - (a.windows?.length || 0);
    if (windowDiff !== 0) return windowDiff;
    const lengthDiff = String(b.title).length - String(a.title).length;
    if (lengthDiff !== 0) return lengthDiff;
    return String(a.id).localeCompare(String(b.id));
  })[0];
}

function summaryScore(text) {
  const value = String(text || '').trim();
  if (!value) return -1;
  let score = Math.min(60, value.length) / 10;
  if (/(?:다|요|했다|된다|밝혔다|전했다|말했다|보인다|전망이다|것이다)\s*[.!?]?$/u.test(value)) score += 5;
  if (/(?:사진|제공|캡처|갈무리|기자단|AFP|로이터|Getty)/iu.test(value)) score -= 8;
  return score;
}

function pickLead(members, representative) {
  let best = representative;
  let bestScore = summaryScore(representative.summary) + 0.5; // 대표 기사에 살짝 가산
  for (const member of members) {
    const score = summaryScore(member.summary);
    if (score > bestScore) {
      best = member;
      bestScore = score;
    }
  }
  return String(best.summary || '').trim().slice(0, 240);
}

function pickCategory(members) {
  const counts = new Map();
  for (const member of members) {
    const category = member.category || 'general';
    counts.set(category, (counts.get(category) || 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => {
    if (b[1] !== a[1]) return b[1] - a[1];
    return CATEGORY_ORDER.indexOf(a[0]) - CATEGORY_ORDER.indexOf(b[0]);
  })[0][0];
}

function pickUrl(members, representative) {
  const ordered = [representative, ...members];
  for (const member of ordered) {
    const url = httpsUrl(member.url);
    if (url) return url;
  }
  return '';
}

function buildSources(members) {
  const bySource = new Map();
  for (const member of members) {
    const id = member.sourceId || member.sourceName || 'unknown';
    const url = httpsUrl(member.url);
    const existing = bySource.get(id);
    if (!existing || (!existing.url && url)) {
      bySource.set(id, {
        id,
        name: member.sourceName || id,
        url,
        headline: String(member.title || '').slice(0, 200),
        weight: Number(member.weight) || 1,
      });
    }
  }
  return [...bySource.values()].sort((a, b) => {
    if (b.weight !== a.weight) return b.weight - a.weight;
    return a.name.localeCompare(b.name, 'ko');
  });
}

/** 묶음 하나 → 순위에 쓰는 숫자 */
export function scoreCluster(members) {
  const sourceMap = new Map();
  for (const member of members) {
    const id = member.sourceId || member.sourceName || 'unknown';
    sourceMap.set(id, Math.max(sourceMap.get(id) || 0, Number(member.weight) || 1));
  }
  const windows = new Set(members.flatMap((member) => member.windows || []));
  const sourceCount = sourceMap.size;
  const windowCount = windows.size;
  const weightSum = [...sourceMap.values()].reduce((sum, weight) => sum + weight, 0);
  const breadth = Math.min(6, Math.max(0, members.length - 1));
  const score = 10 * sourceCount + 6 * windowCount + 4 * weightSum + breadth;
  return {
    score: Math.round(score * 10) / 10,
    sourceCount,
    windowCount,
    weightSum: Math.round(weightSum * 10) / 10,
    memberCount: members.length,
    windows: [...windows].sort(),
  };
}

/**
 * 스냅샷 → 발행호
 * @returns {{date:string, generatedAt:string, stats:object, stories:Array}}
 */
export function buildEdition(snapshot, options = {}) {
  const { maxStories = 20, cluster = {} } = options;
  const items = Array.isArray(snapshot?.items) ? snapshot.items : [];
  const clusters = clusterItems(items, cluster);

  const stories = clusters
    .map((clusterEntry) => {
      const members = clusterEntry.members;
      const representative = pickRepresentative(members);
      const score = scoreCluster(members);
      const sources = buildSources(members);
      const published = members
        .map((member) => member.publishedAt)
        .filter(Boolean)
        .sort();
      return {
        headline: String(representative.title).slice(0, 200),
        lead: pickLead(members, representative),
        url: pickUrl(members, representative),
        category: pickCategory(members),
        score: score.score,
        sourceCount: score.sourceCount,
        windowCount: score.windowCount,
        weightSum: score.weightSum,
        memberCount: score.memberCount,
        windows: score.windows,
        sources,
        firstSeen: members.map((member) => member.firstSeen).filter(Boolean).sort()[0] || '',
        lastSeen: members.map((member) => member.lastSeen).filter(Boolean).sort().at(-1) || '',
        publishedAt: published.at(-1) || '',
      };
    })
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (b.sourceCount !== a.sourceCount) return b.sourceCount - a.sourceCount;
      if (b.windowCount !== a.windowCount) return b.windowCount - a.windowCount;
      if (a.lastSeen !== b.lastSeen) return a.lastSeen < b.lastSeen ? 1 : -1;
      return a.headline.localeCompare(b.headline, 'ko');
    })
    .slice(0, maxStories)
    .map((story, index) => ({ rank: index + 1, ...story }));

  const sources = new Set(items.map((item) => item.sourceId).filter(Boolean));
  const windows = new Set(items.flatMap((item) => item.windows || []));
  return {
    date: snapshot?.date || '',
    generatedAt: new Date().toISOString(),
    stats: {
      items: items.length,
      clusters: clusters.length,
      stories: stories.length,
      sources: sources.size,
      windows: windows.size,
    },
    stories,
  };
}
