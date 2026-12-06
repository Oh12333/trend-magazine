import test from 'node:test';
import assert from 'node:assert/strict';
import { loadCatalog } from '../scripts/lib/catalog.mjs';
import { addToPublished, toPublishedEntry } from '../scripts/lib/publish.mjs';

const catalog = await loadCatalog('data/sources.json');
const candidate = {
  name: '(주)테스트 대상', category: '기업', officialUrl: 'https://example.com',
  evidence: [{ sourceId: 'bcorp-kr', tier: 1, type: '인증', status: 'valid', expiresAt: '2028-01-01' }],
};

test('게시 기록에는 슬러그·분야·근거가 들어간다', () => {
  const entry = toPublishedEntry(candidate, { slug: '2026-12-11', category: '기업', publishedAt: '2026-12-11', catalog });
  assert.equal(entry.slug, '2026-12-11');
  assert.equal(entry.status, 'active');
  assert.equal(entry.evidence[0].sourceId, 'bcorp-kr');
  assert.equal(entry.evidence[0].expiresAt, '2028-01-01');
});

test('같은 슬러그는 다시 넣지 않는다', () => {
  const entry = toPublishedEntry(candidate, { slug: '2026-12-11', category: '기업', publishedAt: '2026-12-11', catalog });
  const { added, reason } = addToPublished([entry], entry);
  assert.equal(added, false);
  assert.match(reason, /슬러그/);
});

test('표기가 달라도 같은 대상은 다시 넣지 않는다', () => {
  const entry = toPublishedEntry(candidate, { slug: '2026-12-18', category: '기업', publishedAt: '2026-12-18', catalog });
  const { added, reason } = addToPublished([{ slug: '2026-12-04', name: '테스트 대상' }], entry);
  assert.equal(added, false);
  assert.match(reason, /이미 소개/);
});

test('새 대상은 추가된다', () => {
  const entry = toPublishedEntry(candidate, { slug: '2026-12-18', category: '기업', publishedAt: '2026-12-18', catalog });
  const { added, items } = addToPublished([{ slug: '2026-12-04', name: '다른 곳' }], entry);
  assert.equal(added, true);
  assert.equal(items.length, 2);
});
