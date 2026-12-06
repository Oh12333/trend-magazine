// Section 8 판정 (여섯 단계, 위에서 걸리는 순서대로)
import { scoreCandidate } from './scoring.mjs';

export const VERDICTS = {
  DISQUALIFIED: '제외(결격)',
  OVER_AGE: '제외(15세 초과)',
  NO_EVIDENCE: '보류(유효 근거 없음)',
  ACTIVITY_UNCONFIRMED: '보류(최근 활동 확인)',
  BASIC_UNCONFIRMED: '보류(기본 조건 확인)',
  CANDIDATE: '후보',
};

/**
 * @param {object} candidate
 * @param {object} catalog
 * @param {{asOf?:string}} opts
 * @returns {{verdict:string, step:number, reason:string, scoreReturn:object}}
 */
export function judge(candidate, catalog, { asOf = candidate.asOf } = {}) {
  const score = scoreCandidate(candidate, catalog, { asOf });
  const ageLimit = catalog.rules.ageLimit ?? 15;

  // 1. 결격
  if (candidate.disqualified === true) {
    return result(VERDICTS.DISQUALIFIED, 1, candidate.disqualifyReason || '결격 사유 해당', score);
  }
  // 2. 15세 초과
  if (candidate.ageRating !== null && candidate.ageRating !== undefined && Number(candidate.ageRating) > ageLimit) {
    return result(VERDICTS.OVER_AGE, 2, `관람 등급 ${candidate.ageRating}세`, score);
  }
  // 3. 유효 근거 없음
  if (!score.hasValidEvidence) {
    return result(VERDICTS.NO_EVIDENCE, 3, '유효한 인증·수상 없음(만료·3년 초과 포함)', score);
  }
  // 4. 최근 3개월 활동 미확인
  if (candidate.recentActivity !== true) {
    return result(VERDICTS.ACTIVITY_UNCONFIRMED, 4, '최근 3개월 활동 미확인', score);
  }
  // 5. 기본 조건 미확인 (15세 확인 포함)
  if (candidate.basicConditions !== true || candidate.ageRating === null || candidate.ageRating === undefined) {
    return result(VERDICTS.BASIC_UNCONFIRMED, 5, '기본 조건(실체·활동기간·15세 이하) 미확인', score);
  }
  return result(VERDICTS.CANDIDATE, 6, '모든 관문 통과', score);
}

function result(verdict, step, reason, scoreReturn) {
  return { verdict, step, reason, scoreReturn };
}

/** 후보 배열을 판정해 정렬(점수 → 시의성 → 확인일)까지 해 둔다. */
export function rankCandidates(candidates, catalog, { asOf } = {}) {
  const judged = candidates.map((c) => {
    const { verdict, reason, scoreReturn } = judge(c, catalog, { asOf: asOf || c.asOf });
    return { candidate: c, verdict, reason, score: scoreReturn };
  });
  judged.sort((a, b) => {
    if (b.score.total !== a.score.total) return b.score.total - a.score.total;
    const t = Number(Boolean(b.candidate.timely)) - Number(Boolean(a.candidate.timely));
    if (t !== 0) return t;
    const d = String(b.candidate.verifiedDate || '').localeCompare(String(a.candidate.verifiedDate || ''));
    if (d !== 0) return d;
    return String(a.candidate.name).localeCompare(String(b.candidate.name), 'ko');
  });
  return judged;
}
