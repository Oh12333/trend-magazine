#!/usr/bin/env node
// 피클 이웃 조사툴(미니앱)이 읽는 data.js 를 candidates.json + sources.json 에서 다시 만든다.
//
//   node scripts/build-miniapp-data.mjs [--out ../shining-neighbor-miniapp/data.js] [--as-of 2026-12-06]
//
// 점수는 lib/scoring.mjs 를 그대로 써서 자동화 파이프라인과 같은 값을 낸다.
// 미니앱이 화면에 그대로 쓸 수 있도록 사람이 읽는 말(라벨)까지 여기서 붙인다.
import { loadCatalog } from './lib/catalog.mjs';
import { scoreCandidate } from './lib/scoring.mjs';
import { readJson, writeText, parseArgs, addDays, yearsBetween } from './lib/util.mjs';

const args = parseArgs();
const candidatesFile = args.candidates || 'data/candidates.json';
const sourcesFile = args.sources || 'data/sources.json';
const publishedFile = args.published || 'data/published.json';
const outFile = args.out || '../shining-neighbor-miniapp/data.js';
const CATS = ['기업', '단체', '사이트·앱', '방송·콘텐츠', '인물'];

const catalog = await loadCatalog(sourcesFile);
const doc = await readJson(candidatesFile);
let publishedDoc = { items: [] };
try {
  publishedDoc = await readJson(publishedFile);
} catch (err) {
  console.error(`published.json 을 읽지 못했습니다(${publishedFile}): ${err.message}`);
}
const list = doc.candidates || [];
const asOf = args['as-of'] || doc.updatedAt || new Date().toISOString().slice(0, 10);

// 같은 주소를 몇 곳이 함께 쓰는지 (명단·공고 페이지 판별)
const urlCount = new Map();
for (const c of list) {
  const u = c.officialUrl || '';
  if (u) urlCount.set(u, (urlCount.get(u) || 0) + 1);
}

const isSample = (c) => c.name?.startsWith('[샘플]') || c.isSample === true || c.sample === true;

const TIER_POINTS = { 1: 50, 2: 35, 3: 20 };

function urlKind(url, source, shared) {
  if (!url) return 'none';
  if (shared >= 2) return 'list';
  if (source && (url === source.url || url === source.listUrl)) return 'list';
  if (/\.pdf($|\?)/i.test(url)) return 'pdf';
  return 'page';
}

const items = list.map((c) => {
  const sample = isSample(c);
  const ev = c.evidence || [];
  const primary = ev.find((e) => e.primary) || ev[0] || null;
  const sourceId = primary?.sourceId || '';
  const source = catalog.byId.get(sourceId) || null;
  const sourceName = primary?.displayName || source?.name || sourceId || '출처 미확인';
  const score = scoreCandidate(c, catalog, { asOf });
  // 등급·점수는 '아직 유효한' 주 근거만 쓴다 (만료·3년 초과 근거는 등급 미확인)
  const validPrimary = score.primary || null;
  const tier = validPrimary ? Number(validPrimary.tier || source?.tier || 0) || null : null;
  const inv = c.investigation || null;
  const news = inv?.news || null;
  const url = c.officialUrl || '';
  const shared = url ? urlCount.get(url) || 1 : 0;
  const award = primary?.awardedAt || '';

  return {
    id: c.id,
    name: c.name,
    cat: c.category,
    sourceId,
    sourceName,
    url,
    urlKind: urlKind(url, source, shared),
    urlSharedBy: shared,
    tier,
    tierLabel: tier ? `${tier}등급` : '등급 미확인',
    tierScore: tier ? TIER_POINTS[tier] || 0 : 0,
    certScore: Math.round(score.certScore * 10) / 10,
    bonus: Math.round((score.certScore - (tier ? TIER_POINTS[tier] || 0 : 0)) * 10) / 10,
    recencyScore: score.recencyScore,
    recencyLabel: score.recencyLabel || '',
    baseScore: Math.round((tier ? TIER_POINTS[tier] || 0 : 0) + score.recencyScore),
    score: Math.round(score.total * 10) / 10,
    hasDate: Boolean(award || primary?.expiresAt),
    awardedAt: award,
    evidenceType: primary?.type || '',
    sample,
    disq: c.disqualified === true,
    disqReason: c.disqualifyReason || '',
    verifiedAt: c.verifiedDate || '',
    memo: c.memo || '',
    reason: (c.reason || []).slice(0, 4).map((r) => ({ type: r.type || '', text: r.text || '' })),
    ageRating: c.ageRating ?? null,
    activityNote: c.activityNote || '',
    invAt: inv?.investigatedAt || '',
    invStatus: inv?.status || '',
    invMemo: inv?.memo || '',
    actDraft: inv?.activityDraft ?? null,
    actBasis: inv?.activityBasis || [],
    newsTotal: news ? news.recentCount ?? 0 : null,
    newsLatest: news?.latestDate || '',
    newsError: news?.error || '',
    riskCount: news ? news.riskNewsCount ?? 0 : null,
    riskHits: news ? Object.entries(news.riskKeywords || {}).sort((a, b) => b[1] - a[1]).map(([w]) => w) : [],
    riskArticles: (news?.riskSamples || []).map((s) => ({
      title: s.title || '',
      link: s.link || '',
      date: s.date || '',
      source: s.source || '',
      keywords: s.keywords || [],
    })),
    transHints: (inv?.transparencyHints || []).map((h) => ({ word: h.word, count: h.count })),
    httpOk: inv?.official ? inv.official.ok === true : null,
    httpStatus: inv?.official?.status ?? null,
    httpTitle: inv?.official?.title || '',
  };
});

const counts = {};
for (const c of CATS) counts[c] = items.filter((i) => i.cat === c && !i.sample).length;

// 소개 완료 탭이 쓰는 목록 (published.json 그대로, 화면에 필요한 것만)
// 재점검(recheck.mjs)과 같은 규칙으로 '확인이 필요한' 사항을 함께 계산한다.
function recheckIssues(it, asOfDate) {
  const issues = [];
  for (const e of it.evidence || []) {
    if (e.type === '인증' || e.expiresAt) {
      if (!e.expiresAt) issues.push('인증 유효기간 미기록');
      else if (e.expiresAt < asOfDate) issues.push(`인증 만료(${e.expiresAt})`);
      else if (e.expiresAt <= addDays(asOfDate, 90)) issues.push(`인증 만료 임박(${e.expiresAt})`);
    }
    if (e.type === '수상' && e.awardedAt && yearsBetween(e.awardedAt, asOfDate) > 3) {
      issues.push(`수상 3년 초과(${e.awardedAt})`);
    }
  }
  return issues;
}

const published = (publishedDoc.items || []).map((it) => {
  const ev = it.evidence || [];
  const expires = ev.map((e) => e.expiresAt).filter(Boolean).sort();
  const issues = recheckIssues(it, asOf);
  return {
    slug: it.slug || '',
    name: it.name || '',
    cat: it.category || '',
    url: it.officialUrl || '',
    publishedAt: it.publishedAt || '',
    checkedAt: it.lastChecked || it.publishedAt || '',
    status: it.status || 'active',
    note: it.sourceNote || '',
    expiresAt: expires[0] || '',
    issues,
    needsAttention: issues.length > 0,
    evidence: ev.slice(0, 2).map((e) => ({
      type: e.type || '',
      tier: e.tier ?? null,
      awardedAt: e.awardedAt || '',
      expiresAt: e.expiresAt || '',
      note: e.note || '',
    })),
  };
});

const payload = {
  generatedAt: asOf,
  asOf,
  total: items.length,
  realTotal: items.filter((i) => !i.sample).length,
  sampleTotal: items.filter((i) => i.sample).length,
  counts,
  published,
  items,
};

const body = `window.NEIGHBOR_DATA = ${JSON.stringify(payload)};\n`;
await writeText(outFile, body);

const inv = items.filter((i) => i.invAt && !i.sample).length;
const risk = items.filter((i) => i.invAt && (i.riskCount || 0) > 0).length;
console.log(JSON.stringify({
  ok: true,
  out: outFile,
  asOf,
  total: payload.total,
  real: payload.realTotal,
  samples: payload.sampleTotal,
  investigated: inv,
  risk,
  counts,
  published: published.length,
  publishedNeedingAttention: published.filter((p) => p.needsAttention).length,
  bytes: body.length,
}, null, 2));
