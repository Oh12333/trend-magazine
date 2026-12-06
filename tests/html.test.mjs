import test from 'node:test';
import assert from 'node:assert/strict';
import { extractAnchors, extractTitle, stripTags, findFlags, decodeEntities } from '../scripts/lib/html.mjs';
import { cleanLabel, looksLikeItem, dueNow, normalizeRecency } from '../scripts/lib/collect-utils.mjs';

const html = `
<html><head><title>2026년 9월 이달의 좋은 프로그램 &amp; 시상식</title></head>
<body>
<a href="/cop/bbs/selectBoardArticle.do?nttId=21825">2026년 9월 「이달의 좋은 프로그램」 시상식</a>
<a href="https://example.com/award/1">KBS 시사기획 창</a>
<a href="/notice">공지사항</a>
<a href="javascript:void(0)">자바스크립트</a>
<a href="/detail"><span>  <b>제38회 한국PD대상</b> 수상작  </span></a>
</body></html>`;

test('제목·엔티티·태그 제거', () => {
  assert.equal(extractTitle(html), '2026년 9월 이달의 좋은 프로그램 & 시상식');
  assert.equal(decodeEntities('&lt;b&gt;'), '<b>');
  assert.match(stripTags('<p>가</p><p>나</p>'), /가\s+나/);
});

test('앵커 추출: 상대 주소 절대화, javascript 제외, 라벨 정리', () => {
  const anchors = extractAnchors(html, 'https://www.kocsc.or.kr/main.do');
  assert.equal(anchors.length, 4);
  assert.ok(anchors.every((a) => /^https:\/\//.test(a.href)));
  assert.ok(!anchors.some((a) => a.href.startsWith('javascript')));
  assert.ok(anchors.some((a) => a.label === '제38회 한국PD대상 수상작'));
});

test('패턴 필터는 href와 라벨 모두에 적용된다', () => {
  const anchors = extractAnchors(html, 'https://www.kocsc.or.kr', { pattern: 'selectBoardArticle' });
  assert.equal(anchors.length, 1);
  assert.match(anchors[0].label, /이달의 좋은/);
});

test('결격 키워드 플래그: 종교·확률형·유해', () => {
  assert.ok(findFlags('○○교회에서 운영하는 재단').some((f) => f.key === 'religion'));
  assert.ok(findFlags('확률형 아이템 중심의 모바일 게임').some((f) => f.key === 'gacha'));
  assert.ok(findFlags('Loot Box 수익 구조').some((f) => f.key === 'gacha'));
  assert.ok(findFlags('도박 사이트 홍보').some((f) => f.key === 'adult'));
});

test('깨끗한 소개글에는 플래그가 없다', () => {
  assert.deepEqual(findFlags('지역 아동에게 책을 나눠 주는 도서관 프로그램입니다.'), []);
});

test('수집 라벨 정리와 항목 판별', () => {
  assert.equal(cleanLabel('새글 2026년 9월 시상식 조회수 1,234'), '2026년 9월 시상식');
  assert.equal(looksLikeItem('더보기'), false);
  assert.equal(looksLikeItem('공지사항'), true);
  assert.equal(looksLikeItem('가'), false);
});

test('수집 주기 판정: 월간·연간·분기·상시', () => {
  assert.equal(dueNow({ schedule: 'always' }, '2026-12-06'), true);
  assert.equal(dueNow({ schedule: 'monthly' }, '2026-12-06'), true);
  assert.equal(dueNow({ schedule: 'annual', months: [12] }, '2026-12-06'), true);
  assert.equal(dueNow({ schedule: 'annual', months: [4] }, '2026-12-06'), false);
  assert.equal(dueNow({ schedule: 'quarterly' }, '2026-12-06'), false);
  assert.equal(dueNow({ schedule: 'quarterly' }, '2027-01-10'), true);
});

test('근거 시점 표기 정규화', () => {
  assert.equal(normalizeRecency('유효 중'), '유효 중');
  assert.equal(normalizeRecency('1년 이내'), '1년 이내');
  assert.equal(normalizeRecency('3년 이내'), '3년 이내');
  assert.equal(normalizeRecency('만료'), '만료·3년 넘음');
  assert.equal(normalizeRecency('3년 넘음'), '만료·3년 넘음');
});
