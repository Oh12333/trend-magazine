import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CATEGORIES, RISK_KEYWORDS, cleanName, newsQuery, googleNewsUrl,
  parseRssItems, parseNaverItems, isoDate, splitByWindow, scanRiskNews,
  riskHits, yearSignals, dateSignals, transparencyHints, hintFlags,
  extractFeedLinks, buildInvestigation, selectTargets, buildReport,
  renderReportMarkdown, categorySummary,
} from '../scripts/lib/investigate.mjs';

const AS_OF = '2026-12-06';

const RSS = `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel>
<item><title>아름다운가게, 나눔 바자 연다 - 연합뉴스</title><link>https://news.example/1</link><pubDate>Fri, 04 Dec 2026 01:00:00 GMT</pubDate><description>&lt;a href="x"&gt;아름다운가게, 나눔 바자 연다&lt;/a&gt;</description><source url="https://yna.co.kr">연합뉴스</source></item>
<item><title><![CDATA[재단 임원 횡령 혐의로 고발 - KBS]]></title><link>https://news.example/2</link><pubDate>Thu, 12 Nov 2026 03:00:00 GMT</pubDate><description>재단 임원 횡령 혐의</description><source>KBS</source></item>
<item><title>2019년 폐업한 업체 기사</title><link>https://news.example/3</link><pubDate>Mon, 01 Apr 2019 00:00:00 GMT</pubDate><description>옛 기사</description><source>옛신문</source></item>
</channel></rss>`;

test('분야 목록은 계획서의 5개 분야 그대로다', () => {
  assert.deepEqual(CATEGORIES, ['기업', '단체', '사이트·앱', '방송·콘텐츠', '인물']);
});

test('이름 정리: 법인 격자·괄호 별칭·(주) 표기를 걷어낸다', () => {
  assert.equal(cleanName('재단법인 아름다운가게'), '아름다운가게');
  assert.equal(cleanName('사단법인 굿네이버스 인터내셔날'), '굿네이버스 인터내셔날');
  assert.equal(cleanName('㈜다누시스'), '다누시스');
  assert.equal(cleanName('글로벌하이텍전자㈜'), '글로벌하이텍전자');
  assert.equal(cleanName('JTBC <서울 자가에 대기업 다니는 김부장 이야기>'), '서울 자가에 대기업 다니는 김부장 이야기');
  assert.equal(cleanName('국악방송 TV <배리어프리 다큐멘터리 나는 예술가>'), '배리어프리 다큐멘터리 나는 예술가');
  assert.equal(cleanName('재단법인'), '재단법인'); // 다 걷어내면 원래 이름을 쓴다
});

test('뉴스 쿼리: 정확 구문 + 최근 구간 제한', () => {
  assert.equal(newsQuery('재단법인 하나금융나눔재단', { windowDays: 90 }), '"하나금융나눔재단" when:90d');
  assert.equal(newsQuery('아름다운가게', { windowDays: 0 }), '"아름다운가게"');
  assert.match(googleNewsUrl('"가" when:90d'), /^https:\/\/news\.google\.com\/rss\/search\?q=/);
  assert.match(googleNewsUrl('"가" when:90d'), /hl=ko&gl=KR&ceid=KR:ko/);
});

test('RSS 파싱: 제목·링크·발행일·출처, 엔티티와 CDATA', () => {
  const items = parseRssItems(RSS);
  assert.equal(items.length, 3);
  assert.equal(items[0].title, '아름다운가게, 나눔 바자 연다 - 연합뉴스');
  assert.equal(items[0].link, 'https://news.example/1');
  assert.equal(items[0].date, '2026-12-04');
  assert.equal(items[0].source, '연합뉴스');
  assert.equal(items[1].title, '재단 임원 횡령 혐의로 고발 - KBS');
  assert.equal(items[1].date, '2026-11-12');
  assert.equal(items[2].date, '2019-04-01');
});

test('네이버 뉴스 응답 파싱: <b> 태그와 엔티티 제거', () => {
  const items = parseNaverItems({
    items: [{ title: '<b>아름다운가게</b> &amp; 나눔', originallink: 'https://example.kr/a', link: 'https://n.news/a', pubDate: 'Fri, 04 Dec 2026 10:00:00 +0900', description: '<b>재단</b> 소식' }],
  });
  assert.equal(items.length, 1);
  assert.equal(items[0].title, '아름다운가게 & 나눔');
  assert.equal(items[0].link, 'https://example.kr/a');
  assert.equal(items[0].date, '2026-12-04');
  assert.equal(items[0].description, '재단 소식');
});

test('날짜 변환: RFC1123·ISO·빈 값', () => {
  assert.equal(isoDate('Fri, 04 Dec 2026 01:00:00 GMT'), '2026-12-04');
  assert.equal(isoDate('2026-12-04T01:00:00+09:00'), '2026-12-04');
  assert.equal(isoDate(''), '');
  assert.equal(isoDate('말도 안 되는 날짜'), '');
});

test('최근 구간 분리: 90일 밖 기사는 older 로', () => {
  const { recent, older } = splitByWindow(parseRssItems(RSS), { asOf: AS_OF, windowDays: 90 });
  assert.equal(recent.length, 2);
  assert.equal(older.length, 1);
  assert.equal(older[0].date, '2019-04-01');
});

test('위험 뉴스: 기사 단위로 세고, 오탐 낱말은 세지 않는다', () => {
  const { recent } = splitByWindow(parseRssItems(RSS), { asOf: AS_OF, windowDays: 90 });
  const risk = scanRiskNews(recent);
  assert.equal(risk.riskNewsCount, 1);
  assert.deepEqual(Object.keys(risk.riskKeywords).sort(), ['고발', '횡령']);
  assert.equal(risk.samples[0].date, '2026-11-12');
  assert.ok(risk.samples[0].keywords.includes('횡령'));

  // 사기 진작·사기 충전은 결격 위험이 아니다
  assert.equal(riskHits('사기', '직원 사기 진작을 위한 워크숍'), 0);
  assert.equal(riskHits('사기', '사기 충전 이벤트'), 0);
  assert.equal(riskHits('사기', '투자 사기 혐의로 기소'), 1);
  // 접근성인증·정보통신부 같은 오탐 낱말도 그대로 존중
  assert.equal(riskHits('불법', '불법 도박 사이트 적발'), 1);
  // 경기소방·자기소개 안의 '기소'는 기소가 아니다
  assert.equal(riskHits('기소', '경기소방 CPR견 홍보대사 위촉'), 0);
  assert.equal(riskHits('기소', '참가자 자기소개 시간'), 0);
  assert.equal(riskHits('기소', '횡령 혐의로 기소된 전 임원'), 1);
  assert.deepEqual(scanRiskNews([{ title: '사기 진작 워크숍', description: '' }]).riskNewsCount, 0);
});

test('위험 키워드는 계획서 목록을 모두 포함한다', () => {
  for (const w of ['사기', '횡령', '배임', '압수수색', '과징금', '뒷광고', '폐업', '파산', '성범죄', '폭행', '고발', '기소', '불법']) {
    assert.ok(RISK_KEYWORDS.includes(w), `${w} 누락`);
  }
});

test('연도·날짜 표기 찾기', () => {
  assert.deepEqual(yearSignals('2026년 사업보고', { years: [2026, 2025] }), [{ year: 2026, count: 1 }]);
  assert.deepEqual(yearSignals('20260원', { years: [2026] }), []); // 숫자에 붙은 것은 연도가 아니다
  const dates = dateSignals('공지 2026-11-28 · 결산 2026.10.02 · 2026년 9월 행사');
  assert.ok(dates.includes('2026-11-28'));
  assert.ok(dates.includes('2026-10-02'));
  assert.ok(dates.includes('2026-09'));
  assert.equal(dateSignals('공지 2026-11-28')[0], '2026-11-28');
});

test('투명성 힌트: 공시·결산·ESG 등', () => {
  const hints = transparencyHints('<nav><a href="/a">공시</a><a href="/b">결산자료</a><a href="/c">ESG 경영</a><a href="/d">채용</a></nav>');
  assert.deepEqual(hints.map((h) => h.word), ['공시', '결산', 'ESG']);
  assert.deepEqual(transparencyHints('<p>안녕하세요</p>'), []);
});

test('종교·정치 의심 표시는 오탐 낱말을 피한다', () => {
  const ok = hintFlags('재단법인 아름다운가게는 정당한 절차를 거쳤습니다');
  assert.deepEqual(ok, []);
  const religion = hintFlags('○○교회가 운영하는 재단');
  assert.ok(religion.some((f) => f.key === 'religion'));
});

test('RSS 피드 주소 추출', () => {
  const html = '<link rel="alternate" type="application/rss+xml" href="/feed.xml">';
  assert.deepEqual(extractFeedLinks(html), ['/feed.xml']);
});

test('조사 결과: 위험 0건 + 최근 뉴스 → clean, 최근 활동 초안 Y', () => {
  const candidate = { id: 'c1', name: '아름다운가게', category: '단체', officialUrl: 'https://example.kr', recentActivity: null };
  const news = { query: '"아름다운가게" when:90d', source: 'google-news-rss', recent: [{ title: '나눔 행사', date: '2026-12-04', description: '' }], older: [] };
  const inv = buildInvestigation(candidate, {
    official: { url: 'https://example.kr', status: 200, ok: true, contentType: 'text/html', title: '아름다운가게', text: '<a href="/a">공시</a><p>2026년 사업보고</p>' },
    news, asOf: AS_OF, windowDays: 90,
  });
  assert.equal(inv.status, 'clean');
  assert.equal(inv.activityDraft, true);
  assert.ok(inv.activityBasis.some((b) => b.includes('뉴스 1건')));
  assert.deepEqual(inv.transparencyHints.map((h) => h.word), ['공시', '사업보고']);
  assert.equal(inv.investigatedAt, AS_OF);
  assert.equal(candidate.recentActivity, null, '사람이 채운 필드는 건드리지 않는다');
});

test('조사 결과: 위험 기사가 있으면 flagged', () => {
  const inv = buildInvestigation({ id: 'c2', name: 'X재단', category: '단체' }, {
    official: { url: 'https://example.kr', status: 200, ok: true, contentType: 'text/html', text: '<p>2026</p>' },
    news: { recent: [{ title: 'X재단 임원 횡령 혐의', date: '2026-11-20', description: '' }], older: [] },
    asOf: AS_OF,
  });
  assert.equal(inv.status, 'flagged');
  assert.equal(inv.news.riskNewsCount, 1);
  assert.match(inv.memo, /위험 키워드 기사 1건/);
});

test('조사 결과: 공식 페이지 실패는 flagged, 근거 없으면 최근 활동은 null(단정하지 않음)', () => {
  const inv = buildInvestigation({ id: 'c3', name: 'Y', category: '기업' }, {
    official: { url: 'https://nope.kr', status: 0, ok: false, error: 'timeout 15000ms', text: '' },
    news: { recent: [], older: [] },
    asOf: AS_OF,
  });
  assert.equal(inv.status, 'flagged');
  assert.equal(inv.activityDraft, null);
  assert.match(inv.memo, /공식 URL 확인 실패/);
  assert.match(inv.memo, /뉴스 0건/);
});

test('조사 결과: 위험 0건이지만 최근 근거가 없으면 promising', () => {
  const inv = buildInvestigation({ id: 'c4', name: 'Z', category: '방송·콘텐츠' }, {
    official: { url: 'https://example.kr', status: 200, ok: true, contentType: 'text/html', text: '<p>2019년 작품</p>' },
    news: { recent: [], older: [] },
    asOf: AS_OF,
  });
  assert.equal(inv.status, 'promising');
  assert.equal(inv.activityDraft, null);
});

test('대상 고르기: 분야만, 샘플 제외, 미조사 우선, limit 적용', () => {
  const candidates = [
    { id: 'a', name: '가', category: '단체' },
    { id: 'b', name: '나', category: '단체', investigation: { investigatedAt: '2026-12-01' } },
    { id: 'c', name: '다', category: '기업' },
    { id: 's', name: '[샘플] 기업 A', category: '기업' },
    { id: 'd', name: '라', category: '단체' },
  ];
  assert.deepEqual(selectTargets(candidates, { category: '단체' }).map((c) => c.id), ['a', 'd', 'b']);
  assert.deepEqual(selectTargets(candidates, { category: '단체', limit: 2 }).map((c) => c.id), ['a', 'd']);
  assert.deepEqual(selectTargets(candidates, { category: '기업' }).map((c) => c.id), ['c']);
  assert.deepEqual(selectTargets(candidates, { category: '기업', includeSamples: true }).map((c) => c.id), ['c', 's']);
  assert.deepEqual(selectTargets(candidates, { category: '단체', force: true }).map((c) => c.id), ['a', 'b', 'd']);
});

test('보고서: 정리됨·유망·확인 필요로 나누고 마크다운을 만든다', () => {
  const results = [
    { id: '1', name: '가재단', category: '단체', status: 'clean', activityDraft: true, official: { ok: true, status: 200 }, news: { recentCount: 3, riskNewsCount: 0, latestDate: '2026-12-04', riskSamples: [] }, transparencyHints: [], memo: '' },
    { id: '2', name: '나재단', category: '단체', status: 'promising', activityDraft: null, official: { ok: true, status: 200 }, news: { recentCount: 0, riskNewsCount: 0, riskSamples: [] }, transparencyHints: [], memo: '' },
    { id: '3', name: '다재단', category: '단체', status: 'flagged', activityDraft: true, official: { ok: true, status: 200 }, news: { recentCount: 5, riskNewsCount: 1, riskSamples: [{ title: '횡령 혐의', link: 'https://n/1', date: '2026-11-01', keywords: ['횡령'], source: 'KBS' }] }, transparencyHints: [], memo: '위험' },
  ];
  const report = buildReport({ results, asOf: AS_OF, category: '단체', limit: 10 });
  assert.equal(report.totals.investigated, 3);
  assert.equal(report.totals.clean, 1);
  assert.equal(report.totals.promising, 1);
  assert.equal(report.totals.flagged, 1);
  const md = renderReportMarkdown(report);
  assert.match(md, /# 1차 자동 조사 — 단체 \(2026-12-06\)/);
  assert.match(md, /위험 키워드가 걸린 기사/);
  assert.match(md, /\[횡령 혐의\]\(https:\/\/n\/1\)/);
  assert.match(md, /최근 90일 뉴스가 없는 후보/);
  assert.match(md, /자동 조사는 `recentActivity`/);
});

test('분야별 집계', () => {
  const summary = categorySummary([
    { category: '기업', investigation: { news: { riskNewsCount: 0 } } },
    { category: '기업', investigation: { news: { riskNewsCount: 2 } } },
    { category: '단체' },
  ]);
  const 기업 = summary.find((s) => s.category === '기업');
  assert.deepEqual(기업, { category: '기업', total: 2, investigated: 2, zeroRisk: 1 });
  assert.equal(summary.length, 5);
});
