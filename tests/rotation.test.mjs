import test from 'node:test';
import assert from 'node:assert/strict';
import { categoryFor, rotationInfo, upcomingFriday, fridayOf, weekIndex, ORDER, fallbackCategories } from '../scripts/lib/rotation.mjs';

test('5주 순환: 2026-11-30 주부터 기업', () => {
  assert.equal(categoryFor('2026-12-04'), '기업');
  assert.equal(categoryFor('2026-12-11'), '단체');
  assert.equal(categoryFor('2026-12-18'), '사이트·앱');
  assert.equal(categoryFor('2026-12-25'), '방송·콘텐츠');
  assert.equal(categoryFor('2027-01-01'), '인물');
  assert.equal(categoryFor('2027-01-08'), '기업');
});

test('주중 어느 요일이든 같은 주면 같은 분야', () => {
  assert.equal(categoryFor('2026-12-07'), '단체');
  assert.equal(categoryFor('2026-12-13'), '단체');
});

test('앵커 이전 주도 음수 나머지로 올바르게 돈다', () => {
  assert.equal(weekIndex('2026-11-23'), -1);
  assert.equal(categoryFor('2026-11-23'), ORDER[4]);
});

test('게시일 계산: 다음 금요일(금요일이면 그날)', () => {
  assert.equal(upcomingFriday('2026-12-06'), '2026-12-11');
  assert.equal(upcomingFriday('2026-12-11'), '2026-12-11');
  assert.equal(upcomingFriday('2026-12-12'), '2026-12-18');
  assert.equal(fridayOf('2026-12-07'), '2026-12-11');
});

test('회전 정보에 월요일·금요일·주차가 함께 나온다', () => {
  const info = rotationInfo('2026-12-11');
  assert.equal(info.monday, '2026-12-07');
  assert.equal(info.friday, '2026-12-11');
  assert.equal(info.weekIndex, 1);
  assert.equal(info.category, '단체');
});

test('폴백 순서는 5개 분야를 한 바퀴 돈다', () => {
  assert.deepEqual(fallbackCategories('방송·콘텐츠'), ['방송·콘텐츠', '인물', '기업', '단체', '사이트·앱']);
  assert.deepEqual(fallbackCategories('인물'), ['인물', '기업', '단체', '사이트·앱', '방송·콘텐츠']);
});
