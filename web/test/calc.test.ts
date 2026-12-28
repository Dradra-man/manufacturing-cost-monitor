import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canCompareRaw, isStale, previousChange, rangeAvailable, rebase, shiftMonths, sliceRange, toCsv, yearChange } from '../src/calc.ts';
import type { Point } from '../src/types.ts';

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
