import test from 'node:test';
import assert from 'node:assert/strict';
import { loadCatalog } from '../scripts/lib/catalog.mjs';

const catalog = await loadCatalog('data/sources.json');

const CORE_IDS = [
  'bcorp-kr', 'good-company-gg', 'guidestar-star', 'volunteer-award', 'national-recommend-award',
  'sharing-national-award', 'gov-innovation-award', 'pop-culture-award', 'monthly-good-program',
  'broadcast-award', 'social-enterprise', 'family-friendly', 'web-accessibility', 'asa-cultural-impact',
  'central-best-proposal', 'i-award', 'creator-support', 'gplay-best', 'asa-award',
];

test('계획서 6장의 19개 기관·제도가 모두 들어 있다', () => {
  for (const id of CORE_IDS) assert.ok(catalog.byId.has(id), `누락: ${id}`);
});

test('등급은 1·2·3만 쓰고, 점수는 50·35·20', () => {
  const tiers = new Set(catalog.sources.map((s) => s.tier));
  assert.deepEqual([...tiers].sort(), [1, 2, 3]);
  assert.equal(catalog.tierPoints(1), 50);
  assert.equal(catalog.tierPoints(2), 35);
  assert.equal(catalog.tierPoints(3), 20);
});

test('모든 출처에 필수 필드와 확인 기록이 있다', () => {
  for (const s of catalog.sources) {
    assert.ok(s.id && s.name && s.url, `필수 필드 누락: ${s.id}`);
    assert.ok(s.category.length >= 1, s.id);
    for (const c of s.category) assert.ok(catalog.rotation.includes(c), `${s.id} 분야 ${c}`);
    assert.ok(['인증', '수상'].includes(s.type), s.id);
    assert.ok(['always', 'monthly', 'quarterly', 'annual'].includes(s.schedule), s.id);
    assert.equal(s.verified.checkedAt, '2026-12-06', `${s.id} 확인일`);
    assert.ok([200, 403].includes(s.verified.httpStatus), `${s.id} 상태`);
  }
});

test('id는 중복되지 않는다', () => {
  const ids = catalog.sources.map((s) => s.id);
  assert.equal(new Set(ids).size, ids.length);
});

test('5개 분야가 모두 근거를 가진다', () => {
  for (const cat of catalog.rotation) {
    const count = catalog.sources.filter((s) => s.category.includes(cat)).length;
    assert.ok(count >= 2, `${cat} 출처 ${count}개`);
  }
});

test('별칭·이름으로도 출처를 찾는다', () => {
  assert.equal(catalog.sourceFor('bcorp-kr').id, 'bcorp-kr');
  assert.equal(catalog.sourceFor('한국가이드스타 — 스타공익법인(GSK 4.1)').id, 'guidestar-star');
  assert.equal(catalog.sourceFor('없는 출처'), null);
});
