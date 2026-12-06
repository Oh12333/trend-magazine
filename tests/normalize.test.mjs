import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeName, sameEntity, findDuplicate, candidateId } from '../scripts/lib/normalize.mjs';

test('법인 표기를 지우고 비교한다', () => {
  assert.equal(normalizeName('(주)트리플래닛'), normalizeName('트리플래닛'));
  assert.equal(normalizeName('주식회사 닷'), normalizeName('닷'));
  assert.equal(normalizeName('재단법인 바보의나눔'), normalizeName('바보의나눔'));
  assert.equal(sameEntity('(주)테스트', '테스트'), true);
});

test('다른 대상은 같은 것으로 보지 않는다', () => {
  assert.equal(sameEntity('트리플래닛', '닷'), false);
  assert.equal(sameEntity('국립어린이박물관', '국립어린이청소년도서관'), false);
});

test('포함 관계(긴 이름)는 같은 대상 후보로 본다', () => {
  assert.equal(sameEntity('굿네이버스 인터내셔날', '굿네이버스'), true);
});

test('이미 소개한 목록에서 찾는다', () => {
  const published = [{ name: '트리플래닛' }, { name: '굿네이버스' }];
  assert.equal(findDuplicate('(주)트리플래닛', published).name, '트리플래닛');
  assert.equal(findDuplicate('없는 곳', published), null);
});

test('id는 같은 이름에 항상 같고, 다른 이름과 겹치지 않는다', () => {
  assert.equal(candidateId('테스트 기업'), candidateId('테스트 기업'));
  assert.notEqual(candidateId('테스트 기업'), candidateId('테스트 기업 2'));
  assert.match(candidateId('테스트 기업'), /^[a-z0-9가-힣-]+$/);
});
