import test from 'node:test';
import assert from 'node:assert/strict';
import { extractAnchors, extractCaptionItems } from '../scripts/lib/html.mjs';
import {
  cleanLabel, looksLikeItem, isMenuOrBoilerplate, isAnchorOnly, selectCollectItems,
} from '../scripts/lib/collect-utils.mjs';

// 비랩 코리아 갤러리 카드(실제 구조 축약)
const bcorpGallery = `
<div class="_item item_gallary">
  <div id="caption_13183621" style="display:none">
    <h4>트리플래닛</h4><p>숲 조성 프로젝트 운영</p>
  </div>
  <a class="item_container" href="https://www.bcorporation.net/en-us/find-a-b-corp/company/tree-planet/" target="_blank">
    <div class="img_wrap"></div><p class="title">트리플래닛<span class="body">숲 조성 프로젝트 운영</span></p>
  </a>
</div>
<div class="_item item_gallary">
  <div id="caption_34216250" style="display:none">
    <h4>아로마티카</h4><p>아로마테라피 기반의 <br /> 두피 및 스킨케어 브랜드</p>
  </div>
  <a class="item_container" href="https://www.bcorporation.net/en-us/find-a-b-corp/company/aromatica/" target="_blank"></a>
</div>
<div class="_item item_gallary">
  <div id="caption_34166803" style="display:none">
    <h4>[한국의 비콥 기업 인터뷰] 제품이 자연으로 돌아가는 순간까지 고민하다</h4><p></p>
  </div>
  <a class="item_container" href="https://blog.naver.com/blab_korea/224415758898" target="_blank"></a>
</div>`;

test('캡션 상자: 이름은 h4만, 설명은 summary로 나눈다', () => {
  const items = extractCaptionItems(bcorpGallery, 'https://bcorporation.kr/BCorp-korea', { pattern: 'find-a-b-corp/company' });
  assert.equal(items.length, 2); // 인터뷰 카드는 링크 패턴에서 걸러진다
  assert.deepEqual(items.map((i) => i.name), ['트리플래닛', '아로마티카']);
  assert.equal(items[0].summary, '숲 조성 프로젝트 운영');
  // <br /> 로 줄이 갈라져도 이름에 설명이 섞이지 않는다
  assert.equal(items[1].summary, '아로마테라피 기반의 두피 및 스킨케어 브랜드');
  assert.ok(items.every((i) => !i.name.includes('아로마테라피')));
  assert.match(items[1].href, /find-a-b-corp\/company\/aromatica/);
});

test('메뉴·바로가기·로그인·약관 링크를 걷어낸다', () => {
  assert.equal(looksLikeItem('아로마티카'), true);
  assert.equal(looksLikeItem('본문 바로가기'), false);
  assert.equal(looksLikeItem('마이페이지'), false);
  assert.equal(looksLikeItem('자주 묻는 질문'), false);
  assert.equal(looksLikeItem('글쓰기'), false);
  assert.equal(looksLikeItem('개인정보처리방침'), false);
  assert.equal(looksLikeItem('이용약관'), false);
  assert.equal(looksLikeItem('다음'), false);
  assert.equal(looksLikeItem('이전'), false);
  assert.equal(looksLikeItem('위로'), false);

  assert.equal(isMenuOrBoilerplate('https://bcorporation.kr/login?back_url=L3Nob3BfbXlwYWdl', '로그인'), true);
  assert.equal(isMenuOrBoilerplate('https://bcorporation.kr/logout.cm?back_url=L0JDb3JwLWtvcmVh', '나가기'), true);
  assert.equal(isMenuOrBoilerplate('https://example.com/faq/list.do', '문의'), true);
  assert.equal(isMenuOrBoilerplate('https://example.com/', '본문 바로가기'), true);
  assert.equal(isMenuOrBoilerplate('https://example.com/award/1', '아로마티카'), false);
});

test('페이지 안 이동(#) 링크와 자바스크립트 템플릿 조각은 후보가 아니다', () => {
  const base = 'https://example.com/list.do?page=1';
  assert.equal(isAnchorOnly('#', base), true);
  assert.equal(isAnchorOnly('https://example.com/list.do?page=1#content', base), true);
  assert.equal(isAnchorOnly('https://example.com/list.do?page=2', base), false);
  assert.equal(isMenuOrBoilerplate('https://example.com/award', "' + label + '"), true);
  assert.equal(isMenuOrBoilerplate('https://example.com/award', '${item.name}'), true);
});

test('메뉴 링크를 먼저 걷어낸 뒤 상한을 적용한다 (아로마티카가 잘리지 않음)', () => {
  const menu = Array.from({ length: 40 }, (_, i) => `<a href="/login?step=${i}">본문 바로가기</a>`).join('\n');
  const companies = Array.from({ length: 5 }, (_, i) => `<a href="https://www.bcorporation.net/en-us/find-a-b-corp/company/c${i}/">기업 ${i}</a>`).join('\n');
  const html = `${menu}\n<a href="#">TOP</a>\n${companies}`;
  const anchors = extractAnchors(html, 'https://example.com/list.do', { pattern: 'find-a-b-corp/company', maxItems: 3000 });
  const { items, filtered } = selectCollectItems(anchors, { baseUrl: 'https://example.com/list.do', maxItems: 5 });
  assert.equal(items.length, 5);
  assert.deepEqual(items.map((i) => i.label), ['기업 0', '기업 1', '기업 2', '기업 3', '기업 4']);
  assert.equal(items[0].name, '기업 0');
  assert.ok(filtered >= 0);

  // 메뉴 링크를 포함한 전체 목록에서도 같은 결과가 나온다
  const all = [{ href: 'https://example.com/', label: '본문 바로가기' }, ...anchors];
  const picked = selectCollectItems(all, { baseUrl: 'https://example.com/', maxItems: 5 });
  assert.equal(picked.items.length, 5);
  assert.ok(picked.items.every((i) => !i.label.includes('바로가기')));
});

test('라벨 정리: 조회수·말머리 제거는 그대로', () => {
  assert.equal(cleanLabel('새글 아로마티카 조회수 12'), '아로마티카');
});
