import test from 'node:test';
import assert from 'node:assert/strict';
import { checkLinks, naverNews, googleNews, dart, DISCLAIMER } from '../scripts/lib/links.mjs';

const candidate = { name: '테스트 이웃', officialUrl: 'https://example.com', verifiedDate: '2026-12-06' };

test('네이버 뉴스 링크는 3년 기간과 인코딩된 이름을 담는다', () => {
  const url = naverNews('테스트 이웃', { asOf: '2026-12-06' });
  assert.match(url, /search\.naver\.com/);
  assert.match(url, /pd=3/);
  assert.match(url, /ds=2023\.12\.07/);
  assert.match(url, /de=2026\.12\.06/);
  assert.match(url, /%ED%85%8C%EC%8A%A4%ED%8A%B8/);
});

test('구글 뉴스는 after: 연산자를 쓴다', () => {
  const url = googleNews('테스트 이웃', { asOf: '2026-12-06' });
  assert.match(url, /news\.google\.com/);
  assert.match(url, /after%3A2023-12-07/);
});

test('DART 링크에 회사명이 들어간다', () => {
  assert.match(dart('테스트 이웃'), /dart\.fss\.or\.kr/);
  assert.match(dart('테스트 이웃'), /textCrpNm=/);
});

test('후보별 체크 링크 7종에 공식 주소가 포함된다', () => {
  const links = checkLinks(candidate, { asOf: '2026-12-06' });
  const keys = links.map((l) => l.key);
  for (const k of ['naver', 'google', 'bigkinds', 'dart', 'nts', 'guidestar', 'official']) assert.ok(keys.includes(k), k);
  assert.equal(links.find((l) => l.key === 'official').url, 'https://example.com');
  assert.ok(links.every((l) => typeof l.url === 'string'));
});

test('면책 문구는 계획서 문장 그대로', () => {
  assert.equal(DISCLAIMER, '선정 시점 기준의 추천이며, 해당 대상을 보증하지 않습니다.');
});
