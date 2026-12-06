import test from 'node:test';
import assert from 'node:assert/strict';
import { loadCatalog } from '../scripts/lib/catalog.mjs';
import { pickForWeek } from '../scripts/lib/pick.mjs';

const catalog = await loadCatalog('data/sources.json');
const asOf = '2026-12-11';
const ev = [{ sourceId: 'guidestar-star', tier: 1, type: '수상', primary: true, status: 'valid', awardedAt: '2026-05-29' }];
const base = { evidence: ev, ageRating: 15, recentActivity: true, basicConditions: true, disqualified: false, verifiedDate: '2026-12-06' };

test('해당 분야 후보 중 최고 점수를 고른다', () => {
  const candidates = [
    { ...base, id: 'a', name: '단체 가', category: '단체' },
    { ...base, id: 'b', name: '단체 나', category: '단체', evidence: [{ sourceId: 'guidestar-star', tier: 1, type: '수상', primary: true, status: 'valid', awardedAt: '2024-05-29' }] },
  ];
  const { pick } = pickForWeek({ candidates, published: [], catalog, category: '단체', asOf });
  assert.equal(pick.candidate.name, '단체 가');
  assert.equal(pick.scoreReturn.total, 80);
});

test('해당 분야에 후보가 없으면 다음 분야로 넘어간다', () => {
  const candidates = [{ ...base, id: 'a', name: '앱 가', category: '사이트·앱' }];
  const { pick, tried } = pickForWeek({ candidates, published: [], catalog, category: '단체', asOf });
  assert.equal(pick.category, '사이트·앱');
  assert.equal(tried[0].category, '단체');
  assert.equal(tried[1].category, '사이트·앱');
});

test('이미 소개한 대상은 다시 고르지 않는다', () => {
  const candidates = [
    { ...base, id: 'a', name: '단체 가', category: '단체' },
    { ...base, id: 'b', name: '단체 나', category: '단체', evidence: [{ sourceId: 'guidestar-star', tier: 1, type: '수상', primary: true, status: 'valid', awardedAt: '2024-05-29' }] },
  ];
  const { pick } = pickForWeek({ candidates, published: [{ name: '단체 가' }], catalog, category: '단체', asOf });
  assert.equal(pick.candidate.name, '단체 나');
});

test('(주) 같은 표기가 달라도 같은 대상으로 보고 제외한다', () => {
  const candidates = [{ ...base, id: 'a', name: '주식회사 단체가', category: '단체' }];
  const { pick } = pickForWeek({ candidates, published: [{ name: '(주)단체가' }], catalog, category: '단체', asOf });
  assert.equal(pick, null);
});

test('후보가 없으면 null과 시도 기록을 돌려준다', () => {
  const { pick, tried } = pickForWeek({ candidates: [], published: [], catalog, category: '기업', asOf });
  assert.equal(pick, null);
  assert.equal(tried.length, 5);
});
