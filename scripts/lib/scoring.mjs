// Section 5 점수 계산
import { yearsBetween } from './util.mjs';

export const JUDGMENT_LABELS = [
  '제외(결격)',
  '제외(15세 초과)',
  '보류(유효 근거 없음)',
  '보류(최근 활동 확인)',
  '보류(기본 조건 확인)',
  '후보',
];

/**
 * 후보의 인증 근거를 유효/무효로 나눈다.
 * - 인증: 유효기간이 지나면 인정하지 않는다(status=expired 또는 expiresAt < asOf)
 * - 수상: 받은 날로부터 3년이 지나면 유효 근거로 쓰지 않는다
 */
export function classifyEvidence(evidence = [], catalog, asOf) {
  const awardYears = catalog.rules.awardValidYears ?? 3;
  return evidence.map((ev) => {
    const type = ev.type || catalog.sourceFor(ev.sourceId)?.type || '수상';
    const tier = Number(ev.tier || catalog.sourceFor(ev.sourceId)?.tier || 0);
    let valid = true;
    let invalidReason = '';
    if (ev.status === 'expired') { valid = false; invalidReason = '만료 표시'; }
    else if (type === '인증' && ev.expiresAt && ev.expiresAt < asOf) { valid = false; invalidReason = `유효기간 만료(${ev.expiresAt})`; }
    else if (type === '수상' && ev.awardedAt && yearsBetween(ev.awardedAt, asOf) > awardYears) { valid = false; invalidReason = `${awardYears}년 초과(${ev.awardedAt})`; }
    return { ...ev, type, tier, valid, invalidReason };
  });
}

/**
 * Section 5 점수.
 * @returns {{certScore:number, recencyScore:number, total:number, hasValidEvidence:boolean,
 *   primary:object|null, extras:object[], bonusApplied:number, evidence:object[],
 *   recencyLabel:string, cappedCert:boolean}}
 */
export function scoreCandidate(candidate, catalog, { asOf = candidate.asOf } = {}) {
  if (!asOf) throw new Error('scoreCandidate: asOf(기준일)가 필요합니다');
  const evidence = classifyEvidence(candidate.evidence || [], catalog, asOf);
  const valid = evidence.filter((e) => e.valid);
  let primary = valid.find((e) => e.primary) || null;
  if (!primary && valid.length) {
    // 주 근거를 지정하지 않았으면 가장 높은 등급(1등급이 가장 높음)을 주 근거로 본다
    primary = [...valid].sort((a, b) => a.tier - b.tier)[0];
  }
  const extras = primary ? valid.filter((e) => e !== primary) : [];

  const primaryPoints = primary ? catalog.tierPoints(primary.tier) : 0;
  const extrasPoints = extras.reduce((sum, e) => sum + catalog.tierPoints(e.tier), 0) / (catalog.rules.extraEvidenceDivisor ?? 2);
  const bonus = candidate.consecutive ? (catalog.rules.consecutiveBonus ?? 10) : 0;
  const rawCert = primaryPoints + extrasPoints + bonus;
  const certScore = primary ? Math.min(catalog.rules.certCap ?? 70, rawCert) : 0;

  // 최신성: 실제 날짜가 확인된 근거에만 준다.
  //  - 인증: 유효기간(expiresAt)이 확인되어야 '유효 중' 30
  //  - 수상: 받은 날(awardedAt)이 확인되어야 1년 이내 30 / 3년 이내 15
  //  - 자동 수집만 된 근거처럼 날짜가 없으면 0 (확인 전에 30을 주지 않는다)
  let recencyScore = 0;
  let recencyLabel = '해당 없음';
  const validCert = valid.find((e) => e.type === '인증' && e.expiresAt);
  const awardWithin1y = valid.find((e) => e.type === '수상' && e.awardedAt && yearsBetween(e.awardedAt, asOf) <= 1);
  const awardWithin3y = valid.find((e) => e.type === '수상' && e.awardedAt);
  if (primary && validCert) { recencyScore = catalog.rules.recency.validCertification; recencyLabel = '유효 중인 인증'; }
  else if (primary && awardWithin1y) { recencyScore = catalog.rules.recency.awardWithin1Year; recencyLabel = '1년 이내 수상'; }
  else if (primary && awardWithin3y) { recencyScore = catalog.rules.recency.awardWithin3Years; recencyLabel = '3년 이내 수상'; }
  else if (primary) { recencyScore = 0; recencyLabel = '기간 확인 필요'; }

  const total = Math.min(catalog.rules.totalCap ?? 100, certScore + recencyScore);

  return {
    certScore: round1(certScore),
    recencyScore,
    total: round1(total),
    hasValidEvidence: Boolean(primary),
    primary,
    extras,
    bonusApplied: bonus,
    rawCert: round1(rawCert),
    cappedCert: rawCert > (catalog.rules.certCap ?? 70),
    evidence,
    recencyLabel,
  };
}

function round1(n) { return Math.round(n * 10) / 10; }
