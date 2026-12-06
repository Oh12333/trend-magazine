import test from 'node:test';
import assert from 'node:assert/strict';
import { loadCatalog } from '../scripts/lib/catalog.mjs';
import { scoreCandidate } from '../scripts/lib/scoring.mjs';

const catalog = await loadCatalog('data/sources.json');
const asOf = '2026-12-06';

function cand(evidence, extra = {}) {
  return {
    name: '테스트 후보', category: '기업', evidence, ageRating: 15,
    recentActivity: true, basicConditions: true, disqualified: false, ...extra,
  };
}

test('1등급 인증 단독: 50 + 최신성 30 = 80', () => {
  const s = scoreCandidate(cand([{ sourceId: 'bcorp-kr', tier: 1, type: '인증', primary: true, status: 'valid', expiresAt: '2027-01-01' }]), catalog, { asOf });
  assert.equal(s.certScore, 50);
  assert.equal(s.recencyScore, 30);
  assert.equal(s.total, 80);
  assert.equal(s.hasValidEvidence, true);
});

test('추가 인증은 등급 점수의 절반 (2등급 17.5)', () => {
  const s = scoreCandidate(cand([
    { sourceId: 'bcorp-kr', tier: 1, type: '인증', primary: true, status: 'valid', expiresAt: '2027-01-01' },
    { sourceId: 'family-friendly', tier: 2, type: '인증', primary: false, status: 'valid', expiresAt: '2027-01-01' },
  ]), catalog, { asOf });
  assert.equal(s.certScore, 67.5);
  assert.equal(s.total, 97.5);
});

test('연속·최고 가점 +10 뒤 인증 합계 70 상한, 총점 100 상한', () => {
  const s = scoreCandidate(cand([
    { sourceId: 'bcorp-kr', tier: 1, type: '인증', primary: true, status: 'valid', expiresAt: '2027-01-01' },
    { sourceId: 'good-company-gg', tier: 1, type: '인증', primary: false, status: 'valid', expiresAt: '2027-01-01' },
  ], { consecutive: true }), catalog, { asOf });
  assert.equal(s.rawCert, 85);
  assert.equal(s.certScore, 70);
  assert.equal(s.total, 100);
  assert.equal(s.cappedCert, true);
});

test('만료된 인증은 인정하지 않는다', () => {
  const s = scoreCandidate(cand([{ sourceId: 'bcorp-kr', tier: 1, type: '인증', primary: true, status: 'valid', expiresAt: '2025-12-31' }]), catalog, { asOf });
  assert.equal(s.hasValidEvidence, false);
  assert.equal(s.certScore, 0);
  assert.equal(s.recencyScore, 0);
  assert.equal(s.total, 0);
});

test('수상 3년 이내는 최신성 15, 3년 초과는 유효 근거 없음', () => {
  const within3 = scoreCandidate(cand([{ sourceId: 'guidestar-star', tier: 1, type: '수상', primary: true, status: 'valid', awardedAt: '2024-05-29' }]), catalog, { asOf });
  assert.equal(within3.recencyScore, 15);
  assert.equal(within3.total, 65);

  const old = scoreCandidate(cand([{ sourceId: 'guidestar-star', tier: 1, type: '수상', primary: true, status: 'valid', awardedAt: '2022-05-29' }]), catalog, { asOf });
  assert.equal(old.hasValidEvidence, false);
  assert.equal(old.total, 0);
});

test('1년 이내 수상은 최신성 30', () => {
  const s = scoreCandidate(cand([{ sourceId: 'monthly-good-program', tier: 1, type: '수상', primary: true, status: 'valid', awardedAt: '2026-09-18' }]), catalog, { asOf });
  assert.equal(s.recencyScore, 30);
  assert.equal(s.total, 80);
});

test('3등급 단독: 20 + 30 = 50, 추가 3등급은 +10', () => {
  const single = scoreCandidate(cand([{ sourceId: 'i-award', tier: 3, type: '수상', primary: true, status: 'valid', awardedAt: '2026-11-28' }]), catalog, { asOf });
  assert.equal(single.certScore, 20);
  assert.equal(single.total, 50);

  const withExtra = scoreCandidate(cand([
    { sourceId: 'i-award', tier: 3, type: '수상', primary: true, status: 'valid', awardedAt: '2026-11-28' },
    { sourceId: 'gplay-best', tier: 3, type: '수상', primary: false, status: 'valid', awardedAt: '2026-11-17' },
  ]), catalog, { asOf });
  assert.equal(withExtra.certScore, 30);
  assert.equal(withExtra.total, 60);
});

test('주 근거를 지정하지 않으면 가장 높은 등급을 주 근거로 쓴다', () => {
  const s = scoreCandidate(cand([
    { sourceId: 'i-award', tier: 3, type: '수상', status: 'valid', awardedAt: '2026-11-28' },
    { sourceId: 'guidestar-star', tier: 1, type: '수상', status: 'valid', awardedAt: '2026-05-29' },
  ]), catalog, { asOf });
  assert.equal(s.primary.sourceId, 'guidestar-star');
  assert.equal(s.extras.length, 1);
  assert.equal(s.certScore, 60);
});

test('인증과 수상이 함께 있으면 최신성은 30', () => {
  const s = scoreCandidate(cand([
    { sourceId: 'guidestar-star', tier: 1, type: '수상', primary: true, status: 'valid', awardedAt: '2024-05-29' },
    { sourceId: 'web-accessibility', tier: 2, type: '인증', primary: false, status: 'valid', expiresAt: '2027-01-01' },
  ]), catalog, { asOf });
  assert.equal(s.recencyScore, 30);
});

test('유효기간을 확인하지 못한 인증은 최신성 0 (자동 수집 근거)', () => {
  const s = scoreCandidate(cand([{ sourceId: 'bcorp-kr', tier: 1, type: '인증', primary: true, status: 'valid' }]), catalog, { asOf });
  assert.equal(s.hasValidEvidence, true); // 근거 자체는 유효
  assert.equal(s.certScore, 50);
  assert.equal(s.recencyScore, 0); // 날짜 없이 30을 주지 않는다
  assert.equal(s.total, 50);
  assert.equal(s.recencyLabel, '기간 확인 필요');
});

test('수상일을 확인하지 못한 수상도 최신성 0', () => {
  const s = scoreCandidate(cand([{ sourceId: 'guidestar-star', tier: 1, type: '수상', primary: true, status: 'valid' }]), catalog, { asOf });
  assert.equal(s.certScore, 50);
  assert.equal(s.recencyScore, 0);
  assert.equal(s.recencyLabel, '기간 확인 필요');
});

test('날짜 없는 근거 때문에 다른 유효 근거의 날짜 점수를 잃지는 않는다', () => {
  const s = scoreCandidate(cand([
    { sourceId: 'bcorp-kr', tier: 1, type: '인증', primary: true, status: 'valid' },
    { sourceId: 'guidestar-star', tier: 1, type: '수상', primary: false, status: 'valid', awardedAt: '2026-05-29' },
  ]), catalog, { asOf });
  assert.equal(s.recencyScore, 30);
  assert.equal(s.recencyLabel, '1년 이내 수상');
});
