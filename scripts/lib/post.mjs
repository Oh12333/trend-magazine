// Section 9 공개 게시물 생성
import { FIGURE_NOTICE, DISCLAIMER, confirmedNone } from './links.mjs';

export const REASON_TYPES = ['사회 기여', '유익함', '꾸준함', '시의성'];

export function requiredCrossChecks(category) {
  const base = [
    { key: 'officialList', label: '인증·수상을 공식 명단 원문에서 재확인' },
    { key: 'twoSources', label: '결격 뉴스를 두 곳 이상에서 확인' },
    { key: 'disqualifierDecisions', label: '결격 9개 항목 판단을 모두 내림(보류 없음)' },
    { key: 'ageAndActivity', label: '15세 이하 등급·최근 3개월 활동 직접 확인' },
  ];
  if (category === '단체' || category === '기업') {
    base.push({ key: 'religion', label: '종교 단체·재단 여부를 공식 연혁·정관에서 확인' });
  }
  if (category === '인물') {
    base.push({ key: 'publicFigure', label: '스스로 공개 활동을 하는 공인인지 확인' });
  }
  base.push({ key: 'postRules', label: '공개 글에 점수·로고·사진이 없고, 선정 이유·확인일·면책 문구가 있음' });
  return base;
}

export function missingCrossChecks(category, crossCheck = {}) {
  return requiredCrossChecks(category).filter((c) => crossCheck[c.key] !== true);
}

/** 선정 이유 검증: 4가지 중 1개 이상, 문장 길이 10자 이상 */
export function validateReasons(reasons = []) {
  const errors = [];
  if (!Array.isArray(reasons) || reasons.length === 0) {
    errors.push('선정 이유가 없습니다(사회 기여·유익함·꾸준함·시의성 중 1개 이상)');
    return errors;
  }
  for (const r of reasons) {
    if (!REASON_TYPES.includes(r.type)) errors.push(`알 수 없는 이유 유형: ${r.type}`);
    if (!r.text || String(r.text).trim().length < 10) errors.push(`이유 문장이 너무 짧습니다: ${r.text || '(없음)'}`);
  }
  return errors;
}

function formatEvidence(ev, catalog) {
  const src = catalog.sourceFor(ev.sourceId);
  const name = ev.displayName || src?.name || ev.name || ev.sourceId;
  const parts = [name];
  if (ev.awardedAt) parts.push(`${ev.awardedAt.slice(0, 4)}년`);
  if (ev.consecutive) parts.push(`${ev.consecutive}년 연속`);
  else if (ev.bonusLabel) parts.push(ev.bonusLabel);
  return parts.join(', ');
}

/**
 * @param {object} input {candidate, category, slug, catalog, crossCheck, asOf}
 */
export function buildPost({ candidate, category, slug, catalog, crossCheck = {}, asOf = candidate.verifiedDate }) {
  const reasons = candidate.reason || [];
  const reasonErrors = validateReasons(reasons);
  const missing = missingCrossChecks(category, crossCheck);
  const status = reasonErrors.length === 0 && missing.length === 0 ? 'ready' : 'draft';

  const evidenceLines = (candidate.evidence || [])
    .map((ev) => `- ${formatEvidence(ev, catalog)}`)
    .filter(Boolean);

  const checks = [];
  const dq = candidate.disqualifierNotes || {};
  const dqText = [
    dq.legal && `${confirmedNone('유죄 판결·기소·진행 중 수사')}`,
    dq.controversy && confirmedNone('미해결 논란'),
    dq.hate && confirmedNone('혐오·차별 표현'),
    dq.sexual && confirmedNone('선정적·폭력적 콘텐츠'),
    dq.harmful && confirmedNone('유해 업종 협찬·홍보'),
    dq.politics && confirmedNone('정당 지지·포교 중심 활동'),
    dq.religion && '종교 법인·종교 재단 아님',
    dq.falseInfo && confirmedNone('허위 정보 논란'),
    dq.gacha && '확률형 아이템 중심 게임 아님',
  ].filter(Boolean);
  if (dqText.length) checks.push(`- 결격 사유: ${dqText.join(' · ')}`);

  const ageText = candidate.ageRating ? `전 연령 (${candidate.ageRating}세 이하)` : '전 연령 (등급 확인)';
  checks.push(`- 관문 통과: 결격 없음 · ${ageText} · 최근 3개월 활동 확인`);
  if (candidate.activityNote) checks.push(`- 활동: ${candidate.activityNote}`);
  checks.push(`- 확인일: ${asOf} (온라인으로 확인된 범위)`);
  checks.push(`- 공식 주소: ${candidate.officialUrl}`);

  const lines = [
    `# 이번 주 빛나는 이웃: ${candidate.name} (${category})`,
    '',
    '**선정 이유**',
    ...reasons.map((r) => `- ${r.type}: ${r.text}`),
    '',
    '**받은 인증·수상**',
    ...(evidenceLines.length ? evidenceLines : ['- 확인된 인증·수상 없음']),
    '',
    '**확인한 사항**',
    ...checks,
    '',
    `> ${DISCLAIMER}`,
  ];
  if (category === '인물') lines.push(`> ${FIGURE_NOTICE}`);

  const markdown = `${lines.join('\n')}\n`;

  return {
    slug,
    status,
    missingCrossChecks: missing,
    reasonErrors,
    markdown,
    json: {
      slug,
      category,
      name: candidate.name,
      reasons,
      evidence: candidate.evidence || [],
      officialUrl: candidate.officialUrl,
      verifiedDate: asOf,
      disclaimer: DISCLAIMER,
      ...(category === '인물' ? { figureNotice: FIGURE_NOTICE } : {}),
      crossCheck,
      status,
      missingCrossChecks: missing.map((m) => m.key),
      generatedAt: new Date().toISOString(),
    },
  };
}
