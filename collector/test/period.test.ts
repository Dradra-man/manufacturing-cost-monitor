import assert from 'node:assert/strict';
import { test } from 'node:test';
import { makeDate, nextPeriod, parsePeriod, periodEnd } from '../period.ts';

test('各形式の期間を初日に変換する', () => {
  for (const [text, start] of [['2026-11', '2026-11-01'], ['202611', '2026-11-01'], ['1960M01', '1960-01-01'],
    ['2026-Q3', '2026-07-01'], ['2026-S2', '2026-07-01'], ['2025', '2025-01-01']]) assert.equal(parsePeriod(text!), start);
  assert.throws(() => parsePeriod('2026-13'));
  assert.throws(() => parsePeriod('最新'));
  assert.throws(() => makeDate(2026, 2, 30));
});

test('頻度ごとの期間の終わりと次の期間', () => {
  assert.equal(periodEnd('2024-02-01', 'M'), '2024-02-29');
  assert.equal(periodEnd('2026-02-21', 'T'), '2026-02-28');
  assert.equal(nextPeriod('2026-12-21', 'T'), '2027-01-01');
  assert.equal(periodEnd('2026-10-01', 'Q'), '2026-12-31');
  assert.equal(periodEnd('2026-07-01', 'S'), '2026-12-31');
  assert.equal(nextPeriod('2026-12-01', 'M'), '2027-01-01');
});
