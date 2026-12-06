import test from 'node:test';
import assert from 'node:assert/strict';
import { loadCatalog } from '../scripts/lib/catalog.mjs';
import { judge, VERDICTS, rankCandidates } from '../scripts/lib/judgment.mjs';

const catalog = await loadCatalog('data/sources.json');
const asOf = '2026-12-06';
const goodEvidence = [{ sourceId: 'bcorp-kr', tier: 1, type: '인증', primary: true, status: 'valid', expiresAt: '2027-01-01' }];

function cand(extra = {}) {
  return { name: '테스트', category: '기업', evidence: goodEvidence, ageRating: 15, recentActivity: true, basicConditions: true, disqualified: false, ...extra };
}

test('1단계: 결격이면 다른 조건과 관계없이 제외', () => {
  const r = judge(cand({ disqualified: true, ageRating: 19, disqualifiedReason: '미해결 논란' }), catalog, { asOf });
  assert.equal(r.verdict, VERDICTS.DISQUALIFIED);
  assert.equal(r.step, 1);
});

test('2단계: 15세 초과는 제외', () => {
  const r = judge(cand({ ageRating: 19 }), catalog, { asOf });
  assert.equal(r.verdict, VERDICTS.OVER_AGE);
  assert.equal(r.step, 2);
});

test('3단계: 유효 근거가 없으면 보류', () => {
  const r = judge(cand({ evidence: [{ sourceId: 'bcorp-kr', tier: 1, type: '인증', primary: true, status: 'expired' }] }), catalog, { asOf });
  assert.equal(r.verdict, VERDICTS.NO_EVIDENCE);
});

test('4단계: 최근 3개월 활동 미확인은 보류', () => {
  const r = judge(cand({ recentActivity: false }), catalog, { asOf });
  assert.equal(r.verdict, VERDICTS.ACTIVITY_UNCONFIRMED);
  const r2 = judge(cand({ recentActivity: null }), catalog, { asOf });
  assert.equal(r2.verdict, VERDICTS.ACTIVITY_UNCONFIRMED);
});

test('5단계: 기본 조건 미확인은 보류', () => {
  const r = judge(cand({ basicConditions: false }), catalog, { asOf });
  assert.equal(r.verdict, VERDICTS.BASIC_UNCONFIRMED);
});

test('15세 등급이 확인되지 않으면 기본 조건 확인으로 보류한다(계획서 4장 전 연령 적합은 기본 조건)', () => {
  const r = judge(cand({ ageRating: null }), catalog, { asOf });
  assert.equal(r.verdict, VERDICTS.BASIC_UNCONFIRMED);
  assert.equal(r.step, 5);
});

test('모든 관문을 통과하면 후보', () => {
  const r = judge(cand(), catalog, { asOf });
  assert.equal(r.verdict, VERDICTS.CANDIDATE);
  assert.equal(r.step, 6);
  assert.equal(r.scoreReturn.total, 80);
});

test('판정 우선순위: 결격 > 15세 > 근거 > 활동 > 기본', () => {
  const allBad = judge(cand({ disqualified: true, ageRating: 19, evidence: [], recentActivity: false, basicConditions: false }), catalog, { asOf });
  assert.equal(allBad.verdict, VERDICTS.DISQUALIFIED);
  const noEvidenceAndAge = judge(cand({ ageRating: 19, evidence: [] }), catalog, { asOf });
  assert.equal(noEvidenceAndAge.verdict, VERDICTS.OVER_AGE);
  const noEvidenceAndActivity = judge(cand({ evidence: [], recentActivity: false }), catalog, { asOf });
  assert.equal(noEvidenceAndActivity.verdict, VERDICTS.NO_EVIDENCE);
});

test('동점이면 이번 주 시의성 → 확인일 → 이름 순', () => {
  const base = { evidence: goodEvidence, ageRating: 15, recentActivity: true, basicConditions: true, disqualified: false };
  const rows = rankCandidates([
    { ...base, name: '나', verifiedDate: '2026-12-06', timely: false },
    { ...base, name: '가', verifiedDate: '2026-12-06', timely: true },
    { ...base, name: '다', verifiedDate: '2026-12-06', timely: false },
  ], catalog, { asOf });
  assert.deepEqual(rows.map((r) => r.candidate.name), ['가', '나', '다']);
});
