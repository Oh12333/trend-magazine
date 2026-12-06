import test from 'node:test';
import assert from 'node:assert/strict';
import { loadCatalog } from '../scripts/lib/catalog.mjs';
import { buildPost, requiredCrossChecks, validateReasons, missingCrossChecks } from '../scripts/lib/post.mjs';

const catalog = await loadCatalog('data/sources.json');
const candidate = {
  id: 'x',
  name: '테스트 단체',
  category: '단체',
  officialUrl: 'https://example.com/org',
  verifiedDate: '2026-12-06',
  ageRating: 15,
  activityNote: '공식 채널 최근 게시물 2026-11-28 확인',
  reason: [
    { type: '사회 기여', text: '지역 아동 학습 지원을 10년 넘게 이어 왔습니다.' },
    { type: '꾸준함', text: '매년 결산과 활동 보고서를 공개해 왔습니다.' },
  ],
  evidence: [{ sourceId: 'guidestar-star', tier: 1, type: '수상', primary: true, status: 'valid', awardedAt: '2026-05-29' }],
  disqualifierNotes: { legal: true, controversy: true, religion: true },
};

function fullCrossCheck(category = '단체') {
  const o = {};
  for (const c of requiredCrossChecks(category)) o[c.key] = true;
  return o;
}

test('게시물 기본 형식: 금요일 슬러그, 분야, 선정 이유, 인증, 확인일, 공식 주소, 면책', () => {
  const post = buildPost({ candidate, category: '단체', slug: '2026-12-11', catalog, crossCheck: fullCrossCheck('단체') });
  assert.equal(post.status, 'ready');
  assert.match(post.markdown, /^# 이번 주 빛나는 이웃: 테스트 단체 \(단체\)/);
  assert.match(post.markdown, /선정 이유/);
  assert.match(post.markdown, /한국가이드스타/);
  assert.match(post.markdown, /확인일: 2026-12-06/);
  assert.match(post.markdown, /공식 주소: https:\/\/example\.com\/org/);
  assert.match(post.markdown, /선정 시점 기준의 추천이며, 해당 대상을 보증하지 않습니다\./);
  assert.match(post.markdown, /확인된 유죄 판결·기소·진행 중 수사 없음/);
  assert.match(post.markdown, /확인된 미해결 논란 없음/);
});

test('점수·로고·사진은 게시물에 없다', () => {
  const post = buildPost({ candidate, category: '단체', slug: '2026-12-11', catalog, crossCheck: fullCrossCheck('단체') });
  assert.doesNotMatch(post.markdown, /점수|총점|인증 점수|최신성/);
  assert.doesNotMatch(post.markdown, /!\[[^\]]*\]\([^)]+\)/); // 마크다운 이미지 금지
  assert.doesNotMatch(post.markdown, /<img/i);
  assert.doesNotMatch(post.markdown, /\b\d{1,3}점\b/);
});

test('인물 분야는 공인 안내 문구가 붙고, 종교 확인은 요구하지 않는다', () => {
  const person = { ...candidate, name: '테스트 인물', category: '인물', reason: [{ type: '유익함', text: '공개 강연과 저술로 과학 지식을 널리 알렸습니다.' }] };
  const post = buildPost({ candidate: person, category: '인물', slug: '2026-12-18', catalog, crossCheck: fullCrossCheck('인물') });
  assert.equal(post.status, 'ready');
  assert.match(post.markdown, /스스로 공개 활동을 하는 공인만 소개합니다/);
  assert.ok(!requiredCrossChecks('인물').some((c) => c.key === 'religion'));
});

test('크로스 체크가 빠지면 초안(draft)이고 남은 항목을 알려 준다', () => {
  const cc = fullCrossCheck('단체');
  delete cc.religion;
  delete cc.twoSources;
  const post = buildPost({ candidate, category: '단체', slug: '2026-12-11', catalog, crossCheck: cc });
  assert.equal(post.status, 'draft');
  assert.deepEqual(post.missingCrossChecks.map((m) => m.key).sort(), ['religion', 'twoSources']);
});

test('선정 이유가 없거나 짧으면 게시 불가', () => {
  assert.ok(validateReasons([]).length > 0);
  assert.ok(validateReasons([{ type: '사회 기여', text: '짧음' }]).length > 0);
  assert.ok(validateReasons([{ type: '알 수 없음', text: '충분히 긴 문장을 넣어도 유형이 틀리면 오류입니다.' }]).length > 0);
  const post = buildPost({ candidate: { ...candidate, reason: [] }, category: '단체', slug: '2026-12-11', catalog, crossCheck: fullCrossCheck('단체') });
  assert.equal(post.status, 'draft');
});

test('크로스 체크 요구 목록은 분야에 따라 다르다', () => {
  assert.ok(requiredCrossChecks('기업').some((c) => c.key === 'religion'));
  assert.ok(requiredCrossChecks('단체').some((c) => c.key === 'religion'));
  assert.ok(!requiredCrossChecks('사이트·앱').some((c) => c.key === 'religion'));
  assert.ok(requiredCrossChecks('인물').some((c) => c.key === 'publicFigure'));
  for (const cat of ['기업', '단체', '사이트·앱', '방송·콘텐츠', '인물']) {
    assert.ok(requiredCrossChecks(cat).some((c) => c.key === 'postRules'));
  }
});

test('라벨 목록에 없는 항목은 남은 체크로 계산된다', () => {
  const cc = fullCrossCheck('기업');
  assert.equal(missingCrossChecks('기업', cc).length, 0);
  assert.equal(missingCrossChecks('기업', {}).length, requiredCrossChecks('기업').length);
});
