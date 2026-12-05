/**
 * 테스트 — 외부 패키지 없이 node --test 로만 돌아갑니다.
 *
 *   node --test tests/trend.test.mjs
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { normalizeSources } from '../scripts/lib/config.mjs';
import { buildEdition, clusterItems, scoreCluster, similarity } from '../scripts/lib/edition.mjs';
import { collectSources, parseDate, parseFeed } from '../scripts/lib/feed.mjs';
import { renderArchivePage, renderEditionPage } from '../scripts/lib/render.mjs';
import { mergeSnapshot, readSnapshot, snapshotStats } from '../scripts/lib/snapshot.mjs';
import {
  canonicalUrl,
  decodeEntities,
  escapeHtml,
  httpsUrl,
  leadSnippet,
  stripHtml,
  tokenize,
} from '../scripts/lib/text.mjs';
import {
  formatKoreanDate,
  kstDateString,
  kstIsoString,
  kstWindow,
  resolvePublishDate,
} from '../scripts/lib/time.mjs';
import { collectSnapshot } from '../scripts/lib/collector.mjs';
import { publishEdition } from '../scripts/lib/publisher.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(here, '..');
const fixtureRoot = path.join(here, 'fixtures');
const node = process.execPath;

const SITE = {
  title: '테스트 매거진',
  tagline: '테스트용',
  description: '',
  baseUrl: 'https://example.com/mag',
  language: 'ko',
  maxStories: 20,
  cluster: { minSharedTokens: 2, jaccard: 0.3, overlap: 0.55 },
};

function runCli(script, args) {
  return spawnSync(node, [path.join(projectRoot, 'scripts', script), ...args], {
    cwd: projectRoot,
    encoding: 'utf8',
    timeout: 60_000,
  });
}

async function tempProject({ sources = [], site = SITE } = {}) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'trend-test-'));
  await mkdir(path.join(root, 'config'), { recursive: true });
  await writeFile(path.join(root, 'config', 'news-sources.json'), JSON.stringify(sources, null, 2));
  await writeFile(path.join(root, 'config', 'site.json'), JSON.stringify(site, null, 2));
  return root;
}

async function withServer(handler, fn) {
  const server = createServer(handler);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    return await fn(port);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

const RSS_SAMPLE = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/">
  <channel>
    <title>연합뉴스</title>
    <link>https://www.yna.co.kr/</link>
    <item>
      <title><![CDATA[삼성전자 3분기 영업이익 4.1조…'깜짝 실적']]></title>
      <link>https://example.com/a?utm_source=x&amp;b=1</link>
      <guid isPermaLink="true">https://example.com/a?utm_source=x&amp;b=1</guid>
      <pubDate>Sat, 05 Dec 2026 08:12:00 +0900</pubDate>
      <description><![CDATA[<p>영업이익이 <b>4.1조원</b>으로 늘었다 &amp; 좋아졌다.</p><script>alert(1)</script>]]></description>
      <category><![CDATA[경제]]></category>
    </item>
    <item>
      <title>기준금리 3.5% 동결</title>
      <link><![CDATA[https://example.com/b?x=1&y=2]]></link>
      <description>금리를 3.5%로 유지했다.</description>
    </item>
  </channel>
</rss>`;

const ATOM_SAMPLE = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>The Verge</title>
  <link rel="alternate" type="text/html" href="https://www.theverge.com/"/>
  <entry>
    <title type="html"><![CDATA[Anthropic investor warns AI could risk extinction]]></title>
    <link rel="alternate" type="text/html" href="https://www.theverge.com/ai/1?utm_source=rss&amp;utm_medium=feed"/>
    <id>https://www.theverge.com/?p=1</id>
    <published>2026-12-05T13:10:00-05:00</published>
    <updated>2026-12-05T13:20:00-05:00</updated>
    <summary type="html"><![CDATA[<p>Billionaire Jaan Tallinn says governments must act.</p>]]></summary>
    <category term="AI"/>
  </entry>
</feed>`;

test('RSS 2.0: CDATA·엔티티·HTML·추적 파라미터를 정리한다', () => {
  const feed = parseFeed(RSS_SAMPLE);
  assert.equal(feed.format, 'rss');
  assert.equal(feed.items.length, 2);
  const [first, second] = feed.items;
  assert.equal(first.title, "삼성전자 3분기 영업이익 4.1조…'깜짝 실적'");
  assert.equal(first.url, 'https://example.com/a?b=1');
  assert.equal(second.url, 'https://example.com/b?x=1&y=2');
  assert.equal(first.publishedAt, '2026-12-04T23:12:00.000Z');
  assert.deepEqual(first.categories, ['경제']);

  const lead = leadSnippet(first.summaryRaw, 200);
  assert.match(lead, /4\.1조원/);
  assert.match(lead, /&/);
  assert.ok(!/<script/i.test(lead), '스크립트는 리드에 남지 않는다');
  assert.ok(!/<\/?p>|<b>/i.test(lead), '태그는 리드에 남지 않는다');
});

test('Atom: link href·summary·published 를 읽는다', () => {
  const feed = parseFeed(ATOM_SAMPLE);
  assert.equal(feed.format, 'atom');
  assert.equal(feed.items.length, 1);
  const [item] = feed.items;
  assert.equal(item.title, 'Anthropic investor warns AI could risk extinction');
  assert.equal(item.url, 'https://www.theverge.com/ai/1');
  assert.equal(item.publishedAt, '2026-12-05T18:10:00.000Z');
  assert.match(leadSnippet(item.summaryRaw), /Jaan Tallinn/);
  assert.deepEqual(item.categories, ['AI']);
});

test('피드가 아닌 HTML·빈 문서는 분명한 오류로 끝난다', () => {
  assert.throws(() => parseFeed('<html><body>blocked</body></html>'), /HTML 페이지/);
  assert.throws(() => parseFeed(''), /empty_feed|빈/);
  assert.throws(
    () => parseFeed('<?xml version="1.0"?><rss><channel></channel></rss>'),
    (error) => error.code === 'no_items',
  );
});

test('엔티티·태그 제거: 두 번 감싼 엔티티와 숨은 태그까지 처리한다', () => {
  assert.equal(decodeEntities('&amp;#8217;'), '’');
  assert.equal(decodeEntities('&#x1F600; &#39; &quot;'), '😀 \' "');
  assert.equal(decodeEntities('AT&amp;T'), 'AT&T');
  const text = stripHtml('<p>가&nbsp;나</p><script>alert(1)</script><b>다</b> &lt;img src=x onerror=alert(1)&gt;');
  assert.equal(text, '가 나 다');
});

test('소수(4.1조·3.5%·25.2도)는 쪼개지지 않는다', () => {
  const tokens = tokenize('삼성전자 3분기 영업이익 4.1조원, 기준금리 3.5% 동결, 제주 25.2도');
  assert.ok(tokens.has('4.1조'), [...tokens].join('|'));
  assert.ok(tokens.has('3.5%'));
  assert.ok(tokens.has('25.2도'));
  assert.ok(tokens.has('3분기'));
  assert.ok(!tokens.has('4'));
  assert.ok(!tokens.has('1조'));
});

test('리드: 사진 설명·출처 표기가 앞에 붙은 문장은 건너뛴다', () => {
  const raw =
    '지난 3일 미 상원 청문회에서 질의를 듣고 있는 젠슨 황 엔비디아 최고경영자(CEO). AFP연합뉴스젠슨 황 CEO가 “모른다”는 답변을 260번 반복한 것으로 드러났다.';
  const lead = leadSnippet(raw, 200);
  assert.ok(!lead.includes('최고경영자(CEO).'), lead);
  assert.match(lead, /260번/);
  assert.ok(!lead.startsWith('AFP'), lead);
  assert.ok(!lead.startsWith('연합뉴스'), lead);

  const captioned =
    '이재명 대통령이 24일 청와대에서 열린 국무회의에서 발언하고 있다. 청와대 사진기자단이재명 대통령은 5일 “사익연합”이 심각하다고 말했다.';
  const second = leadSnippet(captioned, 200);
  assert.ok(!second.includes('발언하고 있다'), second);
  assert.match(second, /사익연합/);
  assert.ok(!second.startsWith('청와대'), second);
});

test('KST 날짜·3시간 구간 경계', () => {
  assert.equal(parseDate('2026-12-05 18:36:44'), '2026-12-05T09:36:44.000Z');
  assert.equal(parseDate('2026-12-05'), '2026-12-04T15:00:00.000Z');
  assert.equal(parseDate('Sat, 05 Dec 2026 08:12:00 +0900'), '2026-12-04T23:12:00.000Z');
  assert.equal(kstDateString(new Date('2026-12-05T14:59:59Z')), '2026-12-05');
  assert.equal(kstWindow(new Date('2026-12-05T14:59:59Z')), '21');
  assert.equal(kstDateString(new Date('2026-12-05T15:00:00Z')), '2026-12-06');
  assert.equal(kstWindow(new Date('2026-12-05T15:00:00Z')), '00');
  assert.equal(kstIsoString(new Date('2026-12-05T15:00:00Z')), '2026-12-06T00:00:00+09:00');
  assert.equal(formatKoreanDate('2026-12-06'), '2026년 12월 6일 (일)');
});

test('발행 날짜: 입력이 없으면 어제 KST, 잘못된 입력은 거부', () => {
  const now = new Date('2026-12-06T07:00:00+09:00');
  assert.deepEqual(resolvePublishDate('', now), { ok: true, date: '2026-12-05', source: 'yesterday' });
  assert.equal(resolvePublishDate('2026-12-01', now).date, '2026-12-01');
  assert.equal(resolvePublishDate('2026-02-30', now).ok, false);
  assert.equal(resolvePublishDate('12/05', now).ok, false);
});

test('URL 정규화: 추적 파라미터·끝 슬래시·대문자 호스트를 합친다', () => {
  assert.equal(canonicalUrl('https://Example.com/a/?utm_source=x&utm_medium=y'), 'https://example.com/a');
  assert.equal(canonicalUrl('https://example.com/a?utm_campaign=z'), 'https://example.com/a');
  assert.equal(canonicalUrl('javascript:alert(1)'), '');
  assert.equal(httpsUrl('https://example.com/a'), 'https://example.com/a');
  assert.equal(httpsUrl('http://example.com/a'), '');
  assert.equal(httpsUrl('javascript:alert(1)'), '');
  assert.equal(httpsUrl('data:text/html,<b>x</b>'), '');
});

test('3시간 스냅샷: 같은 기사는 구간만 더하고, 처음 본 시각은 유지한다', () => {
  const first = mergeSnapshot(null, {
    date: '2026-12-05',
    window: '09',
    runAt: '2026-12-05T09:02:00+09:00',
    items: [
      { id: 'a', title: '삼성전자 3분기 영업이익 4.1조', url: 'https://x.test/a', sourceId: 's1', windows: [] },
      { id: 'b', title: '다른 기사', url: 'https://x.test/b', sourceId: 's2', windows: [] },
    ],
    sourceStatus: [{ sourceId: 's1', name: 'S1', ok: true, items: 1 }],
  });
  assert.equal(first.added, 2);
  assert.deepEqual(first.snapshot.windows, ['09']);
  assert.deepEqual(first.snapshot.items.find((item) => item.id === 'a').windows, ['09']);
  assert.equal(first.snapshot.items.find((item) => item.id === 'a').firstSeen, '2026-12-05T09:02:00+09:00');

  const second = mergeSnapshot(first.snapshot, {
    date: '2026-12-05',
    window: '12',
    runAt: '2026-12-05T12:03:00+09:00',
    items: [
      {
        id: 'a',
        title: '삼성전자 3분기 영업이익 4.1조',
        url: 'https://x.test/a',
        sourceId: 's1',
        summary: '더 긴 설명입니다. 두 문장이 들어 있습니다.',
        windows: [],
      },
      { id: 'c', title: '새 기사', url: 'https://x.test/c', sourceId: 's2', windows: [] },
    ],
  });
  assert.equal(second.added, 1);
  const a = second.snapshot.items.find((item) => item.id === 'a');
  assert.deepEqual(a.windows, ['09', '12']);
  assert.equal(a.firstSeen, '2026-12-05T09:02:00+09:00');
  assert.equal(a.lastSeen, '2026-12-05T12:03:00+09:00');
  assert.match(a.summary, /더 긴 설명/);

  const third = mergeSnapshot(second.snapshot, {
    date: '2026-12-05',
    window: '12',
    runAt: '2026-12-05T12:40:00+09:00',
    items: [{ id: 'a', title: '삼성전자 3분기 영업이익 4.1조', url: 'https://x.test/a', sourceId: 's1', windows: [] }],
  });
  assert.equal(third.repeated, 1);
  assert.deepEqual(third.snapshot.items.find((item) => item.id === 'a').windows, ['09', '12']);

  const stats = snapshotStats(third.snapshot);
  assert.equal(stats.items, 3);
  assert.equal(stats.sources, 2);
  assert.deepEqual(stats.windowList, ['09', '12']);
});

test('제목 묶기: 같은 사건은 한 묶음, 다른 사건은 따로', () => {
  const items = [
    { id: '1', title: '삼성전자 3분기 영업이익 4.1조…반도체 회복', sourceId: 'yna', windows: ['09'] },
    { id: '2', title: "삼성전자 3분기 영업이익 4.1조원…'어닝 서프라이즈'", sourceId: 'khan', windows: ['09'] },
    { id: '3', title: '삼성전자 3분기 영업익 4.1조…4개 분기 만에 반등', sourceId: 'hankyung', windows: ['12'] },
    { id: '4', title: '연준 기준금리 0.25%p 인하…내년 두 차례 더', sourceId: 'yna', windows: ['12'] },
    { id: '5', title: '프랑스, 러 관광비자 절반으로…대러 압박', sourceId: 'chosun', windows: ['12'] },
  ];
  const clusters = clusterItems(items);
  const samsung = clusters.find((cluster) => cluster.members.some((member) => member.id === '1'));
  assert.equal(samsung.members.length, 3, '삼성전자 기사 3건이 한 묶음');
  assert.equal(samsung.sources.size, 3);
  assert.equal(clusters.length, 3);
  assert.ok(!clusters.some((cluster) => cluster.members.some((member) => member.id === '1') && cluster.members.some((member) => member.id === '4')));
});

test('유사도 계산은 겹친 토큰 비율을 돌려준다', () => {
  const left = new Set(['삼성전자', '3분기', '4.1조']);
  const right = new Set(['삼성전자', '3분기', '4.1조', '반도체']);
  const score = similarity(left, right);
  assert.equal(score.shared, 3);
  assert.equal(score.jaccard, 0.75);
  assert.equal(score.overlap, 1);
  assert.equal(similarity(new Set(), right).jaccard, 0);
});

test('순위: 매체 수·구간 수·가중치 순으로 점수가 높아진다', () => {
  const wide = scoreCluster([
    { sourceId: 'a', weight: 1.4, windows: ['09', '12'] },
    { sourceId: 'b', weight: 1.2, windows: ['12'] },
    { sourceId: 'c', weight: 1, windows: ['12'] },
  ]);
  const narrow = scoreCluster([{ sourceId: 'a', weight: 1.4, windows: ['12'] }]);
  assert.ok(wide.score > narrow.score);
  assert.equal(wide.sourceCount, 3);
  assert.equal(wide.windowCount, 2);

  const edition = buildEdition(
    {
      date: '2026-12-05',
      items: [
        { id: '1', title: '연준 기준금리 0.25%p 인하…내년 두 차례 더', sourceId: 'a', sourceName: 'A', weight: 1.2, windows: ['09', '12'], category: 'world', url: 'https://a.test/1' },
        { id: '2', title: '연준 기준금리 0.25%p 인하…한국은행도 압력', sourceId: 'b', sourceName: 'B', weight: 1.2, windows: ['12'], category: 'economy', url: 'https://b.test/2' },
        { id: '3', title: '제주 12월 최고기온 25.2도…역대 최고', sourceId: 'c', sourceName: 'C', weight: 1, windows: ['09'], category: 'general', url: 'https://c.test/3' },
      ],
    },
    { maxStories: 20 },
  );
  assert.equal(edition.stories.length, 2);
  assert.equal(edition.stories[0].rank, 1);
  assert.equal(edition.stories[0].sourceCount, 2);
  assert.ok(edition.stories[0].score > edition.stories[1].score);
  assert.equal(edition.stories[0].sources.length, 2);
});

test('XSS: 제목·설명·출처 이름·링크가 전부 무해해진다', () => {
  const edition = buildEdition(
    {
      date: '2026-12-05',
      items: [
        {
          id: 'evil',
          title: '<script>alert(1)</script>삼성전자',
          summary: '<img src=x onerror="alert(2)">설명',
          url: 'javascript:alert(3)',
          sourceId: 'evil',
          sourceName: '<b>나쁜매체</b>',
          category: 'general',
          weight: 1,
          windows: ['09'],
        },
      ],
    },
    { maxStories: 20 },
  );
  const html = renderEditionPage({ edition, site: SITE, mode: 'index' });
  assert.ok(!/<script/i.test(html), 'script 태그가 없어야 한다');
  assert.ok(!/javascript:/i.test(html), 'javascript: 링크가 없어야 한다');
  assert.ok(!/<img/i.test(html), '설명의 img 태그가 그대로 들어가면 안 된다');
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;삼성전자/);
  assert.match(html, /&lt;img src=x onerror=&quot;alert\(2\)&quot;&gt;설명/);
  assert.match(html, /&lt;b&gt;나쁜매체&lt;\/b&gt;/);
  assert.equal(escapeHtml(`<&>"'`), '&lt;&amp;&gt;&quot;&#39;');
});

test('XSS: http·javascript 링크는 출처 칩에서 빠진다', () => {
  const story = {
    id: 'x',
    title: '기사',
    summary: '',
    url: 'https://ok.test/a',
    sourceId: 'a',
    sourceName: '정상',
    weight: 1,
    windows: ['09'],
  };
  const edition = buildEdition(
    {
      date: '2026-12-05',
      items: [story, { ...story, id: 'y', sourceId: 'b', sourceName: '위험', url: 'http://bad.test/b' }],
    },
    { maxStories: 5 },
  );
  const html = renderEditionPage({ edition, site: SITE, mode: 'index' });
  assert.ok(!html.includes('http://bad.test/b'));
  assert.match(html, /rel="noopener noreferrer"/);
  assert.match(html, /https:\/\/ok\.test\/a/);
});

test('설정: 배열·{sources} 모두 읽고 잘못된 항목은 걸러 낸다', () => {
  const fromArray = normalizeSources([
    { id: 'a', name: 'A', url: 'https://a.test/', feed: 'https://a.test/rss', enabled: true, weight: 1.4 },
  ]);
  assert.equal(fromArray.sources.length, 1);
  assert.equal(fromArray.sources[0].weight, 1.4);

  const fromObject = normalizeSources({
    sources: [
      { id: 'b', name: 'B', url: 'https://b.test/', feed: 'https://b.test/feed', enabled: false },
      { id: 'b', name: '중복', feed: 'https://b.test/feed2' },
      { id: 'c', name: 'C' },
      { name: 'id 없음', feed: 'https://d.test/feed' },
    ],
  });
  assert.equal(fromObject.sources.length, 1);
  assert.equal(fromObject.sources[0].enabled, false);
  assert.equal(fromObject.errors.length, 3);

  assert.throws(() => normalizeSources({ hello: 'world' }), /배열/);
  assert.throws(() => normalizeSources([]), /사용할 수 있는 소스/);
});

test('꺼진 소스는 가져오지 않고, 한 소스가 실패해도 나머지는 쌓인다', async () => {
  const root = await tempProject({
    sources: [
      { id: 'on', name: '켜짐', feed: 'https://on.test/rss', enabled: true },
      { id: 'off', name: '꺼짐', feed: 'https://off.test/rss', enabled: false },
    ],
  });
  try {
    const result = await collectSnapshot({
      root,
      now: new Date('2026-12-05T12:05:00+09:00'),
      fixtures: { on: RSS_SAMPLE, off: RSS_SAMPLE },
      prune: false,
      log: () => {},
    });
    assert.deepEqual(Object.keys(result.snapshot.sources), ['on']);
    assert.ok(result.snapshot.items.every((item) => item.sourceId === 'on'));
    assert.ok(result.snapshot.items.length >= 2);
    assert.deepEqual(result.snapshot.windows, ['12']);

    const snapshotOnDisk = await readSnapshot(root, '2026-12-05');
    assert.equal(snapshotOnDisk.items.length, result.snapshot.items.length);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('수집: 실패한 소스는 error 로 남기고 성공한 소스 기사는 살린다', async () => {
  const sources = [
    { id: 'good', name: '좋음', feed: 'https://good.test/rss' },
    { id: 'bad', name: '나쁨', feed: 'https://bad.test/rss' },
  ];
  const fetchImpl = async (url) => {
    if (String(url).includes('bad')) throw new Error('boom');
    return new Response(RSS_SAMPLE, { status: 200, headers: { 'content-type': 'application/rss+xml; charset=utf-8' } });
  };
  const collected = await collectSources(sources, { fetchImpl, retries: 0, log: () => {} });
  assert.equal(collected.okCount, 1);
  assert.equal(collected.failCount, 1);
  assert.equal(collected.results.find((row) => row.sourceId === 'bad').error, 'network_error');
  assert.ok(collected.items.length >= 2);
  assert.ok(collected.items.every((item) => item.sourceId === 'good'));
});

test('수집: 모든 소스가 실패하면 CollectError 로 끝난다', async () => {
  const root = await tempProject({ sources: [{ id: 'x', name: 'X', feed: 'https://x.test/rss' }] });
  try {
    await assert.rejects(
      collectSnapshot({
        root,
        now: new Date('2026-12-05T09:00:00+09:00'),
        fixtures: {},
        prune: false,
        log: () => {},
      }),
      /모든 소스가 실패/,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('발행: docs/index.html·posts·archive·.nojekyll 을 만들고 지난 호를 쌓는다', async () => {
  const root = await tempProject({
    sources: [{ id: 'yna', name: '연합뉴스', feed: 'https://example.invalid/rss', enabled: true }],
  });
  try {
    for (const [date, window] of [['2026-12-05', '12'], ['2026-12-04', '09']]) {
      const result = await collectSnapshot({
        root,
        now: new Date(`${date}T${window}:05:00+09:00`),
        fixtures: { yna: RSS_SAMPLE },
        only: ['yna'],
        prune: false,
        log: () => {},
      });
      void result;
    }

    const latest = await publishEdition({ root, date: '2026-12-05', now: new Date('2026-12-06T07:00:00+09:00'), log: () => {} });
    assert.equal(latest.indexUpdated, true);
    const indexPath = path.join(root, 'docs', 'index.html');
    const index = await readFile(indexPath, 'utf8');
    assert.match(index, /삼성전자 3분기 영업이익 4\.1조/);
    assert.match(index, /4\.1조원/);
    assert.match(index, /3\.5%/);
    assert.match(index, /개 매체/);

    const post = await readFile(path.join(root, 'docs', 'posts', '2026-12-05.html'), 'utf8');
    assert.match(post, /2026년 12월 5일/);
    assert.equal(await readFile(path.join(root, 'docs', '.nojekyll'), 'utf8'), '');

    const older = await publishEdition({ root, date: '2026-12-04', now: new Date('2026-12-06T07:05:00+09:00'), log: () => {} });
    assert.equal(older.indexUpdated, false, '더 과거 호는 첫 화면을 덮어쓰지 않는다');
    const indexAfter = await readFile(indexPath, 'utf8');
    assert.match(indexAfter, /2026년 12월 5일/);
    assert.ok(!indexAfter.includes('2026년 12월 4일'));

    const archive = await readFile(path.join(root, 'docs', 'archive.html'), 'utf8');
    assert.match(archive, /2026년 12월 5일/);
    assert.match(archive, /2026년 12월 4일/);

    const editions = JSON.parse(await readFile(path.join(root, 'docs', 'editions.json'), 'utf8'));
    assert.equal(editions.editions.length, 2);
    assert.equal(editions.editions[0].date, '2026-12-05');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('발행: 스냅샷이 없으면 PublishError 로 알린다', async () => {
  const root = await tempProject();
  try {
    await assert.rejects(publishEdition({ root, date: '2026-12-05', log: () => {} }), /스냅샷|없습니다/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('CLI 끝에서 끝까지: 예시 피드 수집 → 발행 → 날짜 오류', async () => {
  const root = await tempProject({
    sources: [
      { id: 'yna', name: '연합뉴스', feed: 'https://example.invalid/rss', enabled: true },
      { id: 'verge', name: 'The Verge', feed: 'https://example.invalid/atom', enabled: true },
    ],
  });
  try {
    const collect = runCli('collect.mjs', [
      `--root=${root}`,
      `--fixtures=${path.join(fixtureRoot, 'feeds')}`,
      '--now=2026-12-05T12:05:00+09:00',
      '--quiet',
    ]);
    assert.equal(collect.status, 0, collect.stderr);

    const snapshotFile = path.join(root, 'data', 'snapshots', '2026-12-05.json');
    const snapshot = JSON.parse(await readFile(snapshotFile, 'utf8'));
    assert.deepEqual(snapshot.windows, ['12']);
    assert.ok(snapshot.items.length > 5);

    const publish = runCli('publish.mjs', [`--root=${root}`, '--date=2026-12-05']);
    assert.equal(publish.status, 0, publish.stderr);
    const index = await readFile(path.join(root, 'docs', 'index.html'), 'utf8');
    assert.match(index, /삼성전자/);
    assert.match(index, /rel="noopener noreferrer"/);
    assert.ok((await readFile(path.join(root, 'docs', 'archive.html'), 'utf8')).includes('2026-12-05'));

    const badDate = runCli('publish.mjs', [`--root=${root}`, '--date=2026-13-40']);
    assert.equal(badDate.status, 2);

    const missing = runCli('publish.mjs', [`--root=${root}`, '--date=2026-01-01']);
    assert.equal(missing.status, 1, '스냅샷이 없으면 1');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('네트워크 끝에서 끝까지: 실제 HTTP 로 받아 수집하고, 실패 소스는 기록한다', async () => {
  const rss = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel><title>로컬</title>
<item><title><![CDATA[삼성전자 3분기 영업이익 4.1조…반도체 회복]]></title>
<link>https://example.com/local/1</link>
<description><![CDATA[영업이익이 4.1조원으로 늘었다. 반도체가 회복됐다.]]></description>
<pubDate>Sat, 05 Dec 2026 10:00:00 +0900</pubDate></item>
</channel></rss>`;

  await withServer(
    (req, res) => {
      if (req.url === '/feed.xml') {
        res.writeHead(200, { 'content-type': 'application/rss+xml; charset=utf-8' });
        res.end(rss);
        return;
      }
      if (req.url === '/slow.xml') {
        setTimeout(() => {
          res.writeHead(200, { 'content-type': 'application/rss+xml' });
          res.end(rss);
        }, 400);
        return;
      }
      res.writeHead(500, { 'content-type': 'text/plain' });
      res.end('nope');
    },
    async (port) => {
      const root = await tempProject({
        sources: [
          { id: 'ok', name: '정상', feed: `http://127.0.0.1:${port}/feed.xml`, enabled: true },
          { id: 'bad', name: '오류', feed: `http://127.0.0.1:${port}/bad.xml`, enabled: true },
          { id: 'slow', name: '느림', feed: `http://127.0.0.1:${port}/slow.xml`, enabled: true },
        ],
      });
      try {
        const result = await collectSnapshot({
          root,
          now: new Date('2026-12-05T15:00:00+09:00'),
          timeoutMs: 200,
          prune: false,
          log: () => {},
        });
        assert.equal(result.okCount, 1);
        assert.equal(result.failCount, 2);
        assert.equal(result.snapshot.sources.bad.error, 'http_500');
        assert.equal(result.snapshot.sources.slow.error, 'timeout');
        assert.ok(result.snapshot.items.length >= 1);
        assert.equal(result.snapshot.items[0].sourceName, '정상');
      } finally {
        await rm(root, { recursive: true, force: true });
      }
    },
  );
});

test('지난 호 목록은 최신순이고 비어 있으면 안내를 보여 준다', () => {
  const empty = renderArchivePage({ editions: [], site: SITE, generatedAt: '2026-12-06T07:00:00+09:00' });
  assert.match(empty, /아직 발행된 호가 없습니다/);
  const filled = renderArchivePage({
    editions: [
      { date: '2026-12-04', stories: 3, items: 10, sources: 2 },
      { date: '2026-12-05', stories: 5, items: 20, sources: 4 },
    ],
    site: SITE,
    generatedAt: '2026-12-06T07:00:00+09:00',
  });
  assert.ok(filled.indexOf('2026-12-05') < filled.indexOf('2026-12-04'));
  assert.match(filled, /이야기 5개/);
});

test('번들에 포함된 실제 소스 설정은 8~10곳, 모두 https 피드다', async () => {
  const raw = JSON.parse(await readFile(path.join(projectRoot, 'config', 'news-sources.json'), 'utf8'));
  const { sources } = normalizeSources(raw);
  assert.ok(sources.length >= 8 && sources.length <= 10, `소스 ${sources.length}곳`);
  for (const source of sources) {
    assert.match(source.feed, /^https:\/\//, `${source.id} feed`);
    assert.ok(source.name && source.id);
    assert.ok(source.category);
    assert.ok(source.weight >= 0.5 && source.weight <= 5);
  }
  assert.equal(new Set(sources.map((source) => source.id)).size, sources.length);
});
