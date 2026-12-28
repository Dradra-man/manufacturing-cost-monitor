import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  canCompareRaw, defaultGroup, indexSeries, isStale, monthsChange, previousChange, rangeAvailable, rankingGroups, rebase, recentMoves, shiftMonths,
  sliceRange, spansFor, toCsv, topMoves, yearChange,
} from '../src/calc.ts';
import type { Moves, Point } from '../src/types.ts';

const pts = (...a: [string, number | null][]): Point[] => a.map(([start, value]) => ({ start, value, status: value === null ? 'missing' : 'ok' }));
const monthly = (n: number) => pts(...Array.from({ length: n }, (_, i): [string, number] => [shiftMonths('2020-01-01', i), 100 + i]));

test('月の加減算は月末をそろえる', () => {
  assert.equal(shiftMonths('2026-03-31', -1), '2026-02-28');
  assert.equal(shiftMonths('2026-01-15', -12), '2025-01-15');
  assert.equal(shiftMonths('2025-12-01', 1), '2026-01-01');
});

test('前期比は直前の期間とだけ比べ、間が空いていれば出さない', () => {
  assert.deepEqual(previousChange(pts(['2026-10-01', 100], ['2026-11-01', 110]), 1, 'M'), { pct: 10.000000000000009, from: '2026-10-01' });
  assert.equal(previousChange(pts(['2026-08-01', 100], ['2026-11-01', 110]), 1, 'M'), null);
  assert.equal(previousChange(pts(['2026-09-21', 100], ['2026-10-11', 90]), 1, 'T')!.from, '2026-09-21'); // 国慶節の休止
  assert.equal(previousChange(pts(['2026-10-01', 0], ['2026-11-01', 5]), 1, 'M'), null);
  assert.equal(previousChange(pts(['2026-10-01', 1]), 0, 'M'), null);
});

test('前年比は同じ期間、日次は直近の営業日と比べる', () => {
  assert.equal(Math.round(yearChange(pts(['2025-11-01', 50], ['2026-10-01', 70], ['2026-11-01', 75]), 2, 'M')!.pct), 50);
  assert.equal(yearChange(pts(['2025-10-01', 50], ['2026-11-01', 75]), 1, 'M'), null);
  assert.equal(yearChange(pts(['2025-12-26', 50], ['2026-12-28', 75]), 1, 'D')!.from, '2025-12-26');
  assert.equal(yearChange(pts(['2025-12-01', 50], ['2026-12-28', 75]), 1, 'D'), null);
});

test('データがない期間は選べない', () => {
  const p = monthly(20), last = p.at(-1)!.start;
  assert.deepEqual((['1m', '3m', '6m', '1y', '3y', '5y'] as const).filter(k => rangeAvailable(p, k, last)), ['1m', '3m', '6m', '1y', '3y']);
  const annual = pts(['2022-01-01', 1], ['2023-01-01', 2], ['2024-01-01', 3]);
  assert.deepEqual((['1m', '3m', '6m', '1y', '3y', '5y'] as const).filter(k => rangeAvailable(annual, k, '2024-01-01')), ['1y', '3y']);
  assert.equal(sliceRange(p, '1y', last).length, 13);
});

test('基準時点を100に換算する。基準時点の値がなければ換算しない', () => {
  assert.deepEqual(rebase(pts(['2026-01-01', 50], ['2026-02-01', null], ['2026-03-01', 75]), '2026-01-01', 'M')!.map(p => p.value), [100, null, 150]);
  assert.equal(rebase(pts(['2026-03-01', 75]), '2026-01-01', 'M'), null);
  assert.equal(rebase(pts(['2025-01-01', 75]), '2026-03-01', 'M'), null);
  assert.equal(rebase(pts(['2025-01-01', 50]), '2025-08-01', 'A')![0]!.value, 100);
});

test('通貨、単位、定義が違えば金額のまま比較させない', () => {
  const s = (compareGroup: string | null, unit: string) => ({ compareGroup, unit });
  assert.equal(canCompareRaw([s('a', '円/kg'), s('a', '円/kg')]), true);
  assert.equal(canCompareRaw([s('a', '円/kg'), s('b', '円/kg')]), false);
  assert.equal(canCompareRaw([s('a', '円/kg'), s('a', '円/t')]), false);
  assert.equal(canCompareRaw([s(null, '元/t'), s(null, '元/t')]), false);
  assert.equal(canCompareRaw([]), false);
});

test('更新停止の判定とCSVの引用符', () => {
  assert.equal(isStale('2026-10-31', 'M', '2026-12-29'), false);
  assert.equal(isStale('2024-03-31', 'Q', '2026-12-29'), true);
  assert.equal(toCsv([['a', 'b,"c"', null], [1, '改\n行', 2]]), '\uFEFFa,"b,""c""",\r\n1,"改\n行",2\r\n');
});

test('比較期間ごとの変動率。頻度に合わない比較期間は作らない', () => {
  assert.equal(monthsChange(pts(['2026-08-01', 100], ['2026-10-01', 105], ['2026-11-01', 120]), 2, 'M', 3)!.pct.toFixed(1), '20.0');
  assert.equal(monthsChange(pts(['2026-07-01', 100], ['2026-11-01', 120]), 1, 'M', 3), null);
  assert.deepEqual(spansFor('A'), ['prev']);
  const m = recentMoves(monthly(20), 'M');
  assert.equal(m.length, 4);
  assert.deepEqual(m.at(-1), ['2021-08-01', 119, 'ok', { prev: [0.8475, '2021-07-01'], m3: [2.5862, '2021-05-01'], m6: [5.3097, '2021-02-01'], y1: [11.215, '2020-08-01'] }]);
});

test('ランキングは対象期間と比較元が両方一致する系列だけで集計する', () => {
  const mv = (start: string, from: string, pct: number): Moves => [[start, 1, 'ok', { prev: [pct, from] }]];
  const groups = rankingGroups([
    ['a', mv('2026-10-01', '2026-09-01', 5)], ['b', mv('2026-10-01', '2026-09-01', -3)], ['c', mv('2026-10-01', '2026-09-01', 0)],
    ['late', mv('2026-11-01', '2026-10-01', 99)], ['gap', mv('2026-10-01', '2026-08-01', 88)], ['none', [['2026-10-01', 1, 'ok', { prev: null }]]],
  ], 'prev');
  const g = defaultGroup(groups)!; // 1件だけ公表の早い11月ではなく、そろっている10月を選ぶ
  assert.deepEqual([g.start, g.from, g.list.map(r => r.id)], ['2026-10-01', '2026-09-01', ['a', 'b', 'c']]);
  assert.deepEqual(topMoves(g.list, 1).map(r => r.id), ['a']);
  assert.deepEqual(topMoves(g.list, -1).map(r => r.id), ['b']);
  assert.equal(defaultGroup(rankingGroups([], 'prev')), undefined);
  const many = Array.from({ length: 9 }, (_, i) => ({ id: String(i), value: 1, provisional: false, pct: i - 1 }));
  assert.deepEqual(topMoves(many, 1).map(r => r.pct), [7, 6, 5, 4, 3]);
});

test('複数系列を、値がそろう最初の時点を100にそろえる', () => {
  const input = [{ id: 'a', frequency: 'M' as const, points: monthly(20) }, { id: 'b', frequency: 'M' as const, points: monthly(20).slice(15) }];
  const auto = indexSeries(input, '1y', '2021-08-01', '');
  assert.equal(auto.base, '2021-04-01');
  assert.deepEqual(auto.points.map(p => p.find(x => x.start === '2021-04-01')!.value), [100, 100]);
  assert.deepEqual(indexSeries(input, '1y', '2021-08-01', '2020-09').points.map(p => p.length), [13, 0]);
});
