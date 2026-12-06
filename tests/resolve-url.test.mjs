import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeName, nameRelation, cleanSearchName, appAliases,
  isSharedListUrl, sharedUrlCounts, resolutionNeed, isSampleCandidate,
  SOURCE_RESOLVERS, resolverFor, primarySourceId,
  normalizeHomepageUrl, homepageTries, isRejectedHomepage, verifyHomepage, isHttpOk,
  fetchText, createPoliteFetch,
  guidestarSearchUrl, parseGuidestarSearch, pickGuidestarRow, parseGuidestarDetail,
  resolveGuidestar, guidestarDetailUrl,
  saraminSearchUrl, saraminViewUrl, parseSaraminList, pickSaraminCompany,
  parseSaraminCompany, resolveSaramin,
  playSearchUrl, playAppUrl, parsePlaySearch, parsePlayTitle, cleanAppTitle,
  scoreAppTitle, resolvePlay,
  resolveOfficialUrl, applyResolution, summarizeResolutions,
} from '../scripts/lib/resolve-url.mjs';

// ---------------------------------------------------------------- 테스트 도구

function response({ status = 200, body = '', url = '', contentType = 'text/html; charset=utf-8' } = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    url,
    headers: { get: (k) => (String(k).toLowerCase() === 'content-type' ? contentType : null) },
    text: async () => body,
  };
}

/** [[url조각, 응답|함수], ...] — 앞에서부터 첫 일치를 쓴다. */
function mockFetch(routes) {
  const calls = [];
  const impl = async (url, opts = {}) => {
    calls.push({ url, opts });
    const hit = routes.find(([part]) => String(url).includes(part));
    if (!hit) return response({ status: 404, body: 'not found', url });
    return typeof hit[1] === 'function' ? hit[1](url, opts) : hit[1];
  };
  impl.calls = calls;
  return impl;
}

const GS_SEARCH_BODY = JSON.stringify({
  status: 'success',
  meta: { pagingInfo: { pageNum: 1, pageTotalCount: 1, pageRowCount: 30 } },
  body: [
    { orgName: '아름다운재단', orgId: 'ORG-OTHER', minwonId: 'MIN-OTHER', starCnt: 5, announceDay: '20250101' },
    { orgName: '재단법인 아름다운가게', orgId: 'ORG-1', minwonId: 'MIN-1', starCnt: 5, announceDay: '20250428' },
  ],
});

const GS_DETAIL_BODY = JSON.stringify({
  status: 'success',
  body: {
    npoDetailList: [{ orgName: '재단법인 아름다운가게', homepage: 'www.beautifulstore.org' }],
    npoRecentDetail: { orgName: '재단법인 아름다운가게', homepage: 'www.beautifulstore.org' },
    npoBizList: [],
  },
});

const SM_LIST_HTML = `
<div class="list_item"><h2 class="corp_name"><a href="/zf_user/company-info/view?csn=CSN-AW0001" title="(재)아름다운가게" onclick="goView('CSN-AW0001'); return false;">(재)아름다운가게</a></h2></div>
<div class="list_item"><h2 class="corp_name"><a href="/zf_user/company-info/view?csn=CSN-AF0002" title="(재)아름다운재단">(재)아름다운재단</a></h2></div>
<div class="list_item"><h2 class="corp_name"><a href="/zf_user/company-info/view?csn=CSN-EC0003" title="아름다운가게 에코파티메아리">아름다운가게 에코파티메아리</a></h2></div>
`;

const SM_VIEW_HTML = `
<html><head>
<script type="application/ld+json">{"@context":"https://schema.org","@type":"Organization","name":"(재)아름다운가게 기업정보","legalName":"(재)아름다운가게","sameAs":["www.beautifulstore.org"]}</script>
<script type="application/ld+json">{"@context":"https://schema.org","@type":"Dataset","name":"(재)아름다운가게 2026년 기업정보"}</script>
</head><body>기업정보</body></html>
`;

const PLAY_CARDS = (items) => items.map((x) => `<a class="Si6A0c Gy4nib" href="/store/apps/details?id=${x.id}&hl=ko"><span class="DdYX5">${x.title}</span><span class="wMUdtb">${x.dev || ''}</span></a>`).join('\n');

test('후보 하나 해석: --resolve-urls(force) 면 멀쩡한 주소도 다시 찾는다', async () => {
  const candidate = {
    id: 'c2', name: '아름다운가게', category: '단체', officialUrl: 'https://old-site.kr/',
    evidence: [{ sourceId: 'guidestar-star', primary: true }],
  };
  const fetchImpl = mockFetch([
    ['/eval/result/search/list', response({ body: GS_SEARCH_BODY, contentType: 'application/json' })],
    ['/eval/result/npo/detail', response({ body: GS_DETAIL_BODY, contentType: 'application/json' })],
    ['beautifulstore.org', response({ body: '<title>아름다운가게</title>', url: 'https://www.beautifulstore.org/' })],
  ]);
  assert.equal((await resolveOfficialUrl(candidate, { fetch: mockFetch([]) })).attempted, false);
  const forced = await resolveOfficialUrl(candidate, { fetch: fetchImpl, force: true });
  assert.equal(forced.attempted, true);
  assert.equal(forced.url, 'https://www.beautifulstore.org/');
});

// ---------------------------------------------------------------- 공용 목록 주소

test('공용 목록 주소: 가이드스타 목록·인증현황·보도자료·인재상 PDF 를 알아본다', () => {
  for (const url of [
    'https://www.guidestar.or.kr/web/star/list',
    'https://www.ffsb.kr/ffm/ffmCertStatus.do?menuSeq=1151',
    'https://gnews.gg.go.kr/briefing/brief_gongbo_view.do?BS_CODE=S017&number=71878',
    'https://static.kosaf.go.kr/www/images/pdf/2025_talent_award_winner_resource.pdf',
    'https://www.korea.kr/briefing/pressReleaseView.do?newsId=156788094',
    'https://blog.google/intl/ko-kr/products/android-play-hardware/googleplay-best-of-2026-kr/',
    'https://mois.go.kr/frt/sub/a06/b16/proposition/screen.do',
    'https://www.mohw.go.kr/menu.es?mid=a10308020000',
  ]) {
    const verdict = isSharedListUrl(url);
    assert.equal(verdict.shared, true, url);
    assert.equal(verdict.reason, 'known-list');
  }
});

test('공용 목록 주소: 개별 기관 사이트는 목록이 아니고, 두 후보가 같이 쓰면 shared-count', () => {
  assert.equal(isSharedListUrl('https://www.beautifulstore.org/').shared, false);
  assert.equal(isSharedListUrl('https://www.guidestar.or.kr/').shared, false); // 목록 경로가 아니면 개별 페이지
  assert.equal(isSharedListUrl('').reason, 'missing');
  assert.equal(isSharedListUrl('not a url').reason, 'invalid');
  const shared = isSharedListUrl('https://example-org.kr/', { sharedBy: 2 });
  assert.equal(shared.shared, true);
  assert.equal(shared.reason, 'shared-count');
});

test('같은 주소를 쓰는 후보 수 세기', () => {
  const counts = sharedUrlCounts([
    { officialUrl: 'https://a.kr' },
    { officialUrl: 'https://a.kr' },
    { officialUrl: '' },
    { officialUrl: 'https://b.kr' },
  ]);
  assert.equal(counts.get('https://a.kr'), 2);
  assert.equal(counts.get('https://b.kr'), 1);
  assert.equal(counts.has(''), false);
});

test('해석이 필요한지: 샘플·정상 주소는 건너뛰고 빈 주소·목록 주소는 시도', () => {
  assert.deepEqual(resolutionNeed({ name: '가게', officialUrl: '' }), { needed: true, reason: 'missing' });
  assert.deepEqual(
    resolutionNeed({ name: '가게', officialUrl: 'https://www.ffsb.kr/ffm/ffmCertStatus.do?menuSeq=1151' }),
    { needed: true, reason: 'known-list' },
  );
  assert.deepEqual(resolutionNeed({ name: '가게', officialUrl: 'https://own.kr/' }), { needed: false, reason: 'ok' });
  // 이미 해석해 둔 주소를 다른 후보가 같이 써도 다시 찾지 않는다
  assert.deepEqual(
    resolutionNeed({ name: '가게', officialUrl: 'https://own.kr/', officialUrlSource: 'guidestar' }, { sharedBy: 2 }),
    { needed: false, reason: 'ok' },
  );
  assert.deepEqual(
    resolutionNeed({ name: '가게', officialUrl: 'https://own.kr/' }, { sharedBy: 2 }),
    { needed: true, reason: 'shared-count' },
  );
  assert.deepEqual(resolutionNeed({ name: '[샘플] 기업 A', officialUrl: '' }), { needed: false, reason: 'sample' });
  assert.equal(isSampleCandidate({ name: '[샘플] 기업 A' }), true);
  assert.equal(isSampleCandidate({ name: '기업 A' }), false);
});

test('출처별 해석기: 가이드스타·기업인증·플레이만 해석 대상', () => {
  const src = (id, extra = {}) => ({ name: 'x', evidence: [{ sourceId: id, primary: true }], ...extra });
  assert.equal(resolverFor(src('guidestar-star')), 'guidestar');
  for (const id of ['bcorp-kr', 'good-company-gg', 'social-enterprise', 'family-friendly']) {
    assert.equal(resolverFor(src(id)), 'saramin', id);
    assert.equal(SOURCE_RESOLVERS[id], 'saramin');
  }
  assert.equal(resolverFor(src('gplay-best')), 'play-store');
  assert.equal(resolverFor(src('talent-award')), '');
  assert.equal(primarySourceId({ evidence: [{ sourceId: 'a' }, { sourceId: 'b', primary: true }] }), 'b');
  assert.equal(primarySourceId({}), '');
});

// ---------------------------------------------------------------- 이름 맞추기

test('이름 정규화: 법인 격자·괄호 별칭·공백·문장부호를 걷어낸다', () => {
  assert.equal(normalizeName('재단법인 아름다운가게'), '아름다운가게');
  assert.equal(normalizeName('㈜다누시스'), '다누시스');
  assert.equal(normalizeName('(주)다누시스'), '다누시스');
  assert.equal(normalizeName('주식회사 다누시스'), '다누시스');
  assert.equal(normalizeName('컷츠메이크(Cuts Make)'), '컷츠메이크');
  assert.equal(normalizeName('사회복지법인  따뜻한손'), '따뜻한손');
  assert.equal(normalizeName(''), '');
});

test('이름 관계: 정확 일치만 채택하고, 포함 일치는 짧은 쪽이 충분히 길 때만', () => {
  assert.equal(nameRelation('아름다운가게', '재단법인 아름다운가게'), 'exact');
  assert.equal(nameRelation('KRX국민행복재단', '(재)KRX국민행복재단'), 'exact');
  assert.equal(nameRelation('아름다운가게', '아름다운가게 에코파티메아리'), 'none'); // 6/12
  assert.equal(nameRelation('푸디스트', '사조푸디스트(주)'), 'none'); // 계열사 혼동 방지
  assert.equal(nameRelation('', '아무개'), 'none');
  assert.equal(cleanSearchName('㈜컬리 (마켓컬리)'), '컬리');
});

// ---------------------------------------------------------------- 가이드스타

test('가이드스타: 검색 응답 파싱과 이름 일치 선택', () => {
  const rows = parseGuidestarSearch(JSON.parse(GS_SEARCH_BODY));
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[1], { orgName: '재단법인 아름다운가게', orgId: 'ORG-1', minwonId: 'MIN-1', starCnt: 5, announceDay: '20250428' });
  assert.equal(pickGuidestarRow('아름다운가게', rows).orgId, 'ORG-1');
  assert.equal(pickGuidestarRow('없는재단', rows), null);
  // 정확 일치가 여럿이면 별점·공시일이 높은 쪽
  const dup = [
    { orgName: '재단법인 하나', orgId: 'LOW', starCnt: 1, announceDay: '20200101', minwonId: 'a' },
    { orgName: '하나', orgId: 'HIGH', starCnt: 5, announceDay: '20250101', minwonId: 'b' },
  ];
  assert.equal(pickGuidestarRow('하나', dup).orgId, 'HIGH');
  assert.deepEqual(parseGuidestarSearch({ body: 'nope' }), []);
});

test('가이드스타: 상세 응답에서 법인명·홈페이지를 뽑는다', () => {
  assert.deepEqual(parseGuidestarDetail(JSON.parse(GS_DETAIL_BODY)), {
    orgName: '재단법인 아름다운가게', homepage: 'www.beautifulstore.org',
  });
  assert.deepEqual(parseGuidestarDetail({ body: {} }), { orgName: '', homepage: '' });
  assert.match(guidestarSearchUrl('아름다운가게'), /^https:\/\/www\.guidestar\.or\.kr\/web\/gs\/eval\/result\/search\/list\?pagenum=1&q=/);
  assert.match(decodeURIComponent(guidestarDetailUrl()), /\/web\/gs\/eval\/result\/npo\/detail$/);
});

test('가이드스타 해석: 검색 → 상세 → 홈페이지 HTTP 200 확인까지 통과해야 채택', async () => {
  const fetchImpl = mockFetch([
    ['/eval/result/search/list', response({ body: GS_SEARCH_BODY, contentType: 'application/json' })],
    ['/eval/result/npo/detail', response({ body: GS_DETAIL_BODY, contentType: 'application/json' })],
    ['beautifulstore.org', response({ body: '<title>아름다운가게</title>', url: 'https://www.beautifulstore.org/' })],
  ]);
  const out = await resolveGuidestar('아름다운가게', { fetch: fetchImpl });
  assert.equal(out.error, undefined);
  assert.equal(out.url, 'https://www.beautifulstore.org/');
  assert.equal(out.source, 'guidestar');
  assert.equal(out.matchedName, '재단법인 아름다운가게');
  assert.equal(out.verify.status, 200);
  assert.equal(out.verify.title, '아름다운가게');
  assert.equal(fetchImpl.calls.length, 3);
  // 상세 요청은 POST JSON
  const detailCall = fetchImpl.calls.find((c) => c.url.includes('/npo/detail'));
  assert.equal(detailCall.opts.method, 'POST');
  assert.match(detailCall.opts.body, /ORG-1/);
});

test('가이드스타 해석: 법인 이름이 다르면 채택하지 않는다', async () => {
  const detail = JSON.stringify({ body: { npoRecentDetail: { orgName: '재단법인 다른재단', homepage: 'www.other.kr' } } });
  const fetchImpl = mockFetch([
    ['/eval/result/search/list', response({ body: GS_SEARCH_BODY, contentType: 'application/json' })],
    ['/eval/result/npo/detail', response({ body: detail, contentType: 'application/json' })],
    ['other.kr', response({ body: '<title>다른재단</title>', url: 'https://www.other.kr/' })],
  ]);
  const out = await resolveGuidestar('아름다운가게', { fetch: fetchImpl });
  assert.equal(out.url, undefined);
  assert.match(out.error, /법인 이름 불일치/);
  assert.equal(fetchImpl.calls.some((c) => c.url.includes('other.kr')), false);
});

test('가이드스타 해석: 홈페이지가 없거나 500 이면 실패로 남긴다', async () => {
  const noHome = JSON.stringify({ body: { npoRecentDetail: { orgName: '재단법인 아름다운가게' } } });
  const f1 = mockFetch([
    ['/eval/result/search/list', response({ body: GS_SEARCH_BODY, contentType: 'application/json' })],
    ['/eval/result/npo/detail', response({ body: noHome, contentType: 'application/json' })],
  ]);
  assert.match((await resolveGuidestar('아름다운가게', { fetch: f1 })).error, /홈페이지가 없음/);

  const f2 = mockFetch([
    ['/eval/result/search/list', response({ body: GS_SEARCH_BODY, contentType: 'application/json' })],
    ['/eval/result/npo/detail', response({ body: GS_DETAIL_BODY, contentType: 'application/json' })],
    ['beautifulstore.org', response({ status: 500, body: 'boom' })],
  ]);
  const out = await resolveGuidestar('아름다운가게', { fetch: f2 });
  assert.match(out.error, /홈페이지 확인 실패/);
});

// ---------------------------------------------------------------- 사람인

test('사람인: 검색 목록 HTML 파싱과 이름 선택', () => {
  const list = parseSaraminList(SM_LIST_HTML);
  assert.deepEqual(list.map((x) => x.name), ['(재)아름다운가게', '(재)아름다운재단', '아름다운가게 에코파티메아리']);
  assert.equal(pickSaraminCompany('아름다운가게', list).csn, 'CSN-AW0001');
  assert.equal(pickSaraminCompany('없는회사', list), null);
  assert.equal(pickSaraminCompany('아름다운가게 에코파티메아리', list).csn, 'CSN-EC0003');
  assert.match(saraminSearchUrl('㈜컬리 (마켓컬리)'), /searchword=%EC%BB%AC%EB%A6%AC$/);
  assert.match(saraminViewUrl('CSN 1'), /csn=CSN%201$/);
});

test('사람인: JSON-LD Organization 의 sameAs 만 홈페이지로 쓴다', () => {
  const parsed = parseSaraminCompany(SM_VIEW_HTML);
  assert.equal(parsed.legalName, '(재)아름다운가게');
  assert.equal(parsed.homepage, 'https://www.beautifulstore.org/');

  const social = parseSaraminCompany(`<script type="application/ld+json">${JSON.stringify({
    '@type': 'Organization', legalName: '테스트(주)', sameAs: ['https://www.instagram.com/test', 'test.co.kr'],
  })}</script>`);
  assert.deepEqual(social.homepages, ['https://test.co.kr/', 'https://www.instagram.com/test']); // 자체 도메인 먼저

  assert.deepEqual(parseSaraminCompany('<html></html>'), { legalName: '', name: '', homepages: [], homepage: '' });
});

test('사람인 해석: 이름 일치 + sameAs + HTTP 200 이면 채택', async () => {
  const fetchImpl = mockFetch([
    ['/zf_user/search/company', response({ body: SM_LIST_HTML })],
    ['/zf_user/company-info/view', response({ body: SM_VIEW_HTML })],
    ['beautifulstore.org', response({ body: '<title>아름다운가게</title>', url: 'https://www.beautifulstore.org/' })],
  ]);
  const out = await resolveSaramin('아름다운가게', { fetch: fetchImpl });
  assert.equal(out.url, 'https://www.beautifulstore.org/');
  assert.equal(out.source, 'saramin');
  assert.equal(out.matchedName, '(재)아름다운가게');
  assert.equal(fetchImpl.calls.length, 3);
});

test('사람인 해석: 계열사로 보이는 이름은 붙이지 않는다', async () => {
  const list = '<h2 class="corp_name"><a href="/zf_user/company-info/view?csn=X1" title="사조푸디스트(주)">사조푸디스트(주)</a></h2>';
  const view = `<script type="application/ld+json">${JSON.stringify({ '@type': 'Organization', legalName: '사조푸디스트(주)', sameAs: ['http://www.efoodist.com/'] })}</script>`;
  const fetchImpl = mockFetch([
    ['/zf_user/search/company', response({ body: list })],
    ['/zf_user/company-info/view', response({ body: view })],
    ['efoodist.com', response({ body: '<title>푸디스트</title>', url: 'http://www.efoodist.com/' })],
  ]);
  const out = await resolveSaramin('푸디스트', { fetch: fetchImpl });
  assert.equal(out.url, undefined);
  assert.match(out.error, /이름이 맞는 기업을 찾지 못함/);
});

// ---------------------------------------------------------------- 구글 플레이

test('플레이: 검색 카드 파싱과 이름 대조(낱말 경계)', () => {
  const cards = parsePlaySearch(PLAY_CARDS([
    { id: 'com.foo.bar', title: 'Foo App', dev: 'Foo Dev' },
    { id: 'com.foo.baz', title: 'Baz', dev: 'Baz Dev' },
  ]));
  assert.deepEqual(cards, [
    { id: 'com.foo.bar', title: 'Foo App', developer: 'Foo Dev' },
    { id: 'com.foo.baz', title: 'Baz', developer: 'Baz Dev' },
  ]);
  assert.deepEqual(parsePlaySearch('<html>no cards</html>'), []);

  assert.equal(scoreAppTitle('몽글하루', '몽글하루'), 100);
  assert.equal(scoreAppTitle('몽글하루', '몽글하루 - 하루 한 줄 기록'), 90);
  assert.equal(scoreAppTitle('Calm', 'Calm - 명상, 수면, 휴식'), 90);
  assert.equal(scoreAppTitle('세이브', '세이브힐즈 신발편집매장 saveheels'), 0); // 붙은 낱말은 다른 앱
  assert.equal(scoreAppTitle('세이브', '세이브: 쇼핑 포인트 적립'), 90);
  assert.equal(scoreAppTitle('Box', 'Box'), 100);
  assert.equal(scoreAppTitle('MYBOX', 'Box'), 0);
  assert.equal(scoreAppTitle('SniffSniff', 'SniffSniff - AI 펫 키우기'), 90);
  assert.equal(scoreAppTitle('스타', '몬길: 스타 다이브'), 0); // 2글자는 중간 포함을 인정하지 않음

  assert.deepEqual(appAliases('컷츠메이크(Cuts Make)'), ['컷츠메이크', 'Cuts Make']);
  assert.deepEqual(appAliases('스포티파이'), ['스포티파이']);
});

test('플레이: og:title 에서 앱 이름만 남긴다', () => {
  assert.equal(parsePlayTitle('<meta property="og:title" content="컷츠메이크 - Android 앱 Google Play">'), '컷츠메이크');
  assert.equal(parsePlayTitle('<meta property="og:title" content="Calm - Apps on Google Play">'), 'Calm');
  assert.equal(cleanAppTitle('앱 이름 - Google Play 앱'), '앱 이름');
  assert.equal(parsePlayTitle('<title>제목만 있는 페이지</title>'), '제목만 있는 페이지');
});

test('플레이 해석: 상세 og:title 까지 맞아야 채택', async () => {
  const search = PLAY_CARDS([{ id: 'com.mongle.haru', title: '몽글하루 - 하루 기록', dev: 'Mongle' }]);
  const fetchImpl = mockFetch([
    ['/store/search', response({ body: search })],
    ['/store/apps/details?id=com.mongle.haru', response({ body: '<meta property="og:title" content="몽글하루 - Android 앱 Google Play">', url: 'https://play.google.com/store/apps/details?id=com.mongle.haru&hl=ko' })],
  ]);
  const out = await resolvePlay('몽글하루(Mongle Haru)', { fetch: fetchImpl });
  assert.equal(out.url, playAppUrl('com.mongle.haru'));
  assert.equal(out.source, 'play-store');
  assert.equal(out.matchedApp.id, 'com.mongle.haru');
  assert.equal(out.matchedApp.title, '몽글하루');
  assert.equal(out.matchedApp.score, 100);
});

test('플레이 해석: 비슷한 다른 앱만 나오면 채택하지 않는다', async () => {
  const search = PLAY_CARDS([{ id: 'com.makeshop.powerapp.posteam', title: '세이브힐즈 신발편집매장 saveheels' }]);
  const fetchImpl = mockFetch([
    ['/store/search', response({ body: search })],
    ['/store/apps/details', response({ body: '<meta property="og:title" content="세이브힐즈 신발편집매장 saveheels - Android 앱 Google Play">' })],
  ]);
  const out = await resolvePlay('세이브(Save)', { fetch: fetchImpl });
  assert.equal(out.url, undefined);
  assert.match(out.error, /찾지 못함|맞지 않음/);
  // 상세 페이지까지 확인하러 가지 않는다(잘못된 앱에 요청을 만들지 않음)
  assert.equal(fetchImpl.calls.some((c) => c.url.includes('/store/apps/details')), false);
});

test('플레이 해석: 이름이 접두로만 겹치는 다른 앱은 채택하지 않는다', async () => {
  const search = PLAY_CARDS([{ id: 'com.mmtalk.mmtalk_hospital_android', title: '마미톡 - 병원 고객센터' }]);
  const fetchImpl = mockFetch([
    ['/store/search', response({ body: search })],
    ['/store/apps/details', response({ body: '<meta property="og:title" content="마미톡 - 병원 고객센터 - Android 앱 Google Play">' })],
  ]);
  const out = await resolvePlay('마미톡(MommyTalk)', { fetch: fetchImpl });
  assert.equal(out.url, undefined);
  assert.match(out.error, /맞지 않음/);
  assert.equal(out.tried.length, 1); // 사람이 볼 수 있게 가까운 후보를 남긴다
});

test('플레이 해석: 영어 별칭으로만 걸리는 동명 외국 앱은 보지 않는다', async () => {
  // '세이브' 검색에는 엉뚱한 앱만, 'Save' 검색에는 'Save.' 앱 — 그래도 채택하지 않는다.
  const fetchImpl = mockFetch([
    ['q=Save&', response({ body: PLAY_CARDS([{ id: 'io.getsave.savemobile', title: 'Save.' }]) })],
    ['/store/search', response({ body: PLAY_CARDS([{ id: 'com.makeshop.powerapp.posteam', title: '세이브힐즈 신발편집매장' }]) })],
    ['/store/apps/details', response({ body: '<meta property="og:title" content="Save. - Android 앱 Google Play">' })],
  ]);
  const out = await resolvePlay('세이브(Save)', { fetch: fetchImpl });
  assert.equal(out.url, undefined);
  assert.equal(fetchImpl.calls.some((c) => c.url.includes('q=Save&')), false); // 한국어 이름만 검색
});

// ---------------------------------------------------------------- HTTP 확인

test('HTTP 확인: 200 HTML 만 통과, 403·이미지·목록 주소는 실패', async () => {
  const ok = await verifyHomepage('www.beautifulstore.org', {
    fetch: mockFetch([['beautifulstore.org', response({ body: '<meta property="og:title" content="아름다운가게">', url: 'https://www.beautifulstore.org/' })]]),
  });
  assert.equal(ok.ok, true);
  assert.equal(ok.status, 200);
  assert.equal(ok.title, '아름다운가게');

  const forbidden = await verifyHomepage('https://blocked.kr', { fetch: mockFetch([['blocked.kr', response({ status: 403, body: 'nope' })]]) });
  assert.equal(forbidden.ok, false);
  assert.match(forbidden.error, /HTTP 403/);

  const image = await verifyHomepage('https://img.kr/logo.png', {
    fetch: mockFetch([['img.kr', response({ body: '\u0000PNG', contentType: 'image/png' })]]),
  });
  assert.equal(image.ok, false);
  assert.match(image.error, /HTML 아님/);

  const listUrl = await verifyHomepage('https://www.guidestar.or.kr/web/star/list', { fetch: mockFetch([]) });
  assert.equal(listUrl.ok, false);
  assert.match(listUrl.error, /목록 주소/);
  assert.equal(isRejectedHomepage('https://example.com/x'), true);
  assert.equal(isRejectedHomepage('https://www.beautifulstore.org/'), false);
});

test('HTTP 확인: https 가 막히면 http 로 한 번 더 본다', async () => {
  const fetchImpl = mockFetch([
    ['http://plain.kr', response({ body: '<title>plain</title>', url: 'http://plain.kr/' })],
  ]);
  const out = await verifyHomepage('plain.kr', { fetch: fetchImpl });
  assert.equal(out.ok, true);
  assert.equal(out.finalUrl, 'http://plain.kr/');
  assert.deepEqual(homepageTries('plain.kr'), ['https://plain.kr/', 'http://plain.kr/']);
  assert.deepEqual(homepageTries('   '), []);
  assert.equal(normalizeHomepageUrl('mailto:a@b.kr'), '');
  assert.equal(normalizeHomepageUrl('not-a-host'), '');
});

test('HTTP 요청: 5xx 는 한 번 다시, 4xx 는 그대로 돌려준다', async () => {
  let n = 0;
  const fetchImpl = async () => {
    n += 1;
    return n === 1 ? response({ status: 503, body: 'busy' }) : response({ body: 'ok' });
  };
  const first = await fetchText('https://retry.kr', { fetch: fetchImpl });
  assert.equal(first.ok, true);
  assert.equal(n, 2);

  let m = 0;
  const notFound = async () => { m += 1; return response({ status: 404, body: 'no' }); };
  const res = await fetchText('https://gone.kr', { fetch: notFound });
  assert.equal(res.ok, false);
  assert.equal(m, 1);
  assert.equal(isHttpOk(204), true);
  assert.equal(isHttpOk(302), true);
  assert.equal(isHttpOk(404), false);
});

test('예의상 rate limit: 같은 호스트 요청 사이에 간격을 둔다', async () => {
  const fetchImpl = async () => response({ body: 'ok' });
  const polite = createPoliteFetch({ fetchImpl, defaultGapMs: 60 });
  const started = Date.now();
  await polite('https://same.kr/a');
  await polite('https://same.kr/b');
  assert.ok(Date.now() - started >= 50, '두 번째 요청은 간격을 두고 나가야 한다');
});

// ---------------------------------------------------------------- 조합

test('후보 하나 해석: 목록 주소에서 가이드스타로 개별 홈페이지를 찾는다', async () => {
  const candidate = {
    id: 'c1', name: '아름다운가게', category: '단체', officialUrl: 'https://www.guidestar.or.kr/web/star/list',
    evidence: [{ sourceId: 'guidestar-star', primary: true }],
  };
  const fetchImpl = mockFetch([
    ['/eval/result/search/list', response({ body: GS_SEARCH_BODY, contentType: 'application/json' })],
    ['/eval/result/npo/detail', response({ body: GS_DETAIL_BODY, contentType: 'application/json' })],
    ['beautifulstore.org', response({ body: '<title>아름다운가게</title>', url: 'https://www.beautifulstore.org/' })],
  ]);
  const out = await resolveOfficialUrl(candidate, { fetch: fetchImpl, sharedBy: 32 });
  assert.equal(out.attempted, true);
  assert.equal(out.reason, 'known-list');
  assert.equal(out.url, 'https://www.beautifulstore.org/');
  assert.equal(out.page.status, 200);
  assert.match(out.page.text, /아름다운가게/);

  // dry-run: 반영하지 않는다
  assert.equal(applyResolution(candidate, out, { asOf: '2026-12-07', dryRun: true }), true);
  assert.equal(candidate.officialUrl, 'https://www.guidestar.or.kr/web/star/list');
  assert.equal(candidate.officialUrlSource, undefined);

  assert.equal(applyResolution(candidate, out, { asOf: '2026-12-07' }), true);
  assert.equal(candidate.officialUrl, 'https://www.beautifulstore.org/');
  assert.equal(candidate.officialUrlSource, 'guidestar');
  assert.equal(candidate.officialUrlCheckedAt, '2026-12-07');
  assert.equal(applyResolution(candidate, out, { asOf: '2026-12-07' }), false); // 같은 주소면 다시 쓰지 않음
});

test('후보 하나 해석: 해석기가 없는 출처·정상 주소는 시도하지 않는다', async () => {
  const person = await resolveOfficialUrl({
    name: '김아무개', category: '인물', officialUrl: 'https://static.kosaf.go.kr/x.pdf',
    evidence: [{ sourceId: 'talent-award', primary: true }],
  }, { fetch: mockFetch([]) });
  assert.equal(person.attempted, false);
  assert.equal(person.reason, 'no-resolver');

  const fine = await resolveOfficialUrl({ name: '가게', officialUrl: 'https://own.kr/', evidence: [{ sourceId: 'guidestar-star' }] }, { fetch: mockFetch([]) });
  assert.equal(fine.attempted, false);
  assert.equal(fine.reason, 'ok');
  assert.equal(fine.url, '');
});

test('해석 집계: 시도·성공·실패·건너뜀과 출처별 수', () => {
  const summary = summarizeResolutions([
    { attempted: true, reason: 'known-list', source: 'guidestar', url: 'https://a.kr' },
    { attempted: true, reason: 'missing', source: 'guidestar', url: 'https://b.kr' },
    { attempted: true, reason: 'missing', source: 'saramin', url: '', error: '이름 불일치' },
    { attempted: false, reason: 'ok', source: '', url: '' },
    { attempted: false, reason: 'no-resolver', source: '', url: '' },
  ]);
  assert.equal(summary.attempted, 3);
  assert.equal(summary.resolved, 2);
  assert.equal(summary.failed, 1);
  assert.equal(summary.skipped, 2);
  assert.deepEqual(summary.bySource, { guidestar: 2 });
  assert.equal(summary.failures.length, 1);
  assert.equal(summary.reasons.ok, 1);
  assert.equal(summary.reasons.missing, 2);
});
