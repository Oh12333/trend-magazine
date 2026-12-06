import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeName, sameEntity, findDuplicate, domainKey, sameDomain, candidateId } from '../scripts/lib/normalize.mjs';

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

test('괄호 별칭·영문 표기가 붙어도 같은 대상으로 본다 (닷 ↔ 닷 (Dot))', () => {
  assert.equal(normalizeName('닷 (Dot)'), normalizeName('닷'));
  assert.equal(sameEntity('닷', '닷 (Dot)'), true);
  assert.equal(sameEntity('아로마티카', '아로마티카 (AROMATICA)'), true);
  const published = [{ name: '닷 (Dot)' }, { name: '트리플래닛' }];
  assert.equal(findDuplicate('닷', published)?.name, '닷 (Dot)');
  assert.equal(findDuplicate('DOT', published), null); // 괄호 밖 이름은 그대로 비교한다
});

test('별칭(aliases)과 공식 주소 도메인으로도 같은 대상을 찾는다', () => {
  const items = [{ name: '주식회사 닷', aliases: ['Dot Inc.', '닷인코퍼레이션'], officialUrl: 'https://dotincorp.com' }];
  assert.equal(findDuplicate('Dot Inc.', items)?.name, '주식회사 닷');
  assert.equal(findDuplicate('닷인코퍼레이션', items)?.name, '주식회사 닷');
  assert.equal(findDuplicate('다른 기업', items, { url: 'https://www.dotincorp.com/about' })?.name, '주식회사 닷');
});

test('여러 곳이 함께 쓰는 도메인은 같은 곳 판단에 쓰지 않는다', () => {
  const items = [{ name: '트리플래닛', officialUrl: 'https://bcorporation.kr/BCorp-korea' }];
  assert.equal(sameDomain('https://www.bcorporation.net/x', 'https://bcorporation.kr/y'), false);
  assert.equal(findDuplicate('아로마티카', items, { url: 'https://bcorporation.kr/BCorp-korea' }), null);
  assert.equal(domainKey('https://www.Example.com/a'), 'example.com');
});

test('id는 같은 이름에 항상 같고, 다른 이름과 겹치지 않는다', () => {
  assert.equal(candidateId('테스트 기업'), candidateId('테스트 기업'));
  assert.notEqual(candidateId('테스트 기업'), candidateId('테스트 기업 2'));
  assert.match(candidateId('테스트 기업'), /^[a-z0-9가-힣-]+$/);
});
