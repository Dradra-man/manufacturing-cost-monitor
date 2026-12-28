import type { Frequency } from './types.ts';

const iso = (d: Date) => d.toISOString().slice(0, 10);
const utc = (y: number, m: number, d: number) => new Date(Date.UTC(y, m - 1, d));

export function makeDate(y: number, m: number, d: number): string {
  const date = utc(y, m, d);
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) {
    throw new Error(`日付が不正: ${y}-${m}-${d}`);
  }
  return iso(date);
}

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return iso(d);
}

/** 次の対象期間の初日 */
export function nextPeriod(start: string, freq: Frequency): string {
  const [y, m, d] = start.split('-').map(Number) as [number, number, number];
  switch (freq) {
    case 'D': return addDays(start, 1);
    case 'W': return addDays(start, 7);
    case 'T': return d === 1 ? makeDate(y, m, 11) : d === 11 ? makeDate(y, m, 21) : iso(utc(y, m + 1, 1));
    case 'M': return iso(utc(y, m + 1, 1));
    case 'Q': return iso(utc(y, m + 3, 1));
    case 'S': return iso(utc(y, m + 6, 1));
    case 'A': return iso(utc(y + 1, 1, 1));
  }
}

export const periodEnd = (start: string, freq: Frequency) => addDays(nextPeriod(start, freq), -1);

/** 2026-11 / 202611 / 1960M01 / 2026-Q3 / 2026-S1 / 2025 を期間の初日に変換する */
export function parsePeriod(text: string): string {
  const t = text.trim();
  let m = /^(\d{4})$/.exec(t);
  if (m) return `${m[1]}-01-01`;
  m = /^(\d{4})-?Q([1-4])$/.exec(t);
  if (m) return makeDate(+m[1]!, (+m[2]! - 1) * 3 + 1, 1);
  m = /^(\d{4})-?S([12])$/.exec(t);
  if (m) return makeDate(+m[1]!, m[2] === '1' ? 1 : 7, 1);
  m = /^(\d{4})[-M]?(\d{2})$/.exec(t);
  if (m) return makeDate(+m[1]!, +m[2]!, 1);
  throw new Error(`期間を解釈できない: "${text}"`);
}
