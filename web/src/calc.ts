import type { Change, Frequency, Point, SeriesInfo } from './types.ts';

const DAY = 86_400_000;
const ms = (d: string) => Date.parse(`${d}T00:00:00Z`);
export const daysBetween = (a: string, b: string) => Math.round((ms(b) - ms(a)) / DAY);

/** 月末をまたぐ場合は、その月の末日にそろえる */
export function shiftMonths(date: string, months: number): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  const last = new Date(Date.UTC(y, m + months, 0));
  return new Date(Date.UTC(last.getUTCFullYear(), last.getUTCMonth(), Math.min(d, last.getUTCDate()))).toISOString().slice(0, 10);
}

/** 前期として認める間隔（日）。これより離れた値とは比べない。旬次は春節などの休止1回分まで許す */
const PREV_LIMIT: Record<Frequency, number> = { D: 10, T: 25, W: 15, M: 31, Q: 92, S: 184, A: 366 };
/** 対象期間の末日からこの日数を過ぎたら、更新が止まっている可能性を示す */
const STALE_LIMIT: Record<Frequency, number> = { D: 14, T: 60, W: 45, M: 150, Q: 300, S: 450, A: 1100 };

export const isStale = (end: string, frequency: Frequency, today: string) => daysBetween(end, today) > STALE_LIMIT[frequency];

const change = (now: number, base: Point | undefined): Change | null =>
  base && base.value ? { pct: (now / base.value - 1) * 100, from: base.start } : null;

export function previousChange(valued: Point[], i: number, frequency: Frequency): Change | null {
  const now = valued[i], base = valued[i - 1];
  return now && base && daysBetween(base.start, now.start) <= PREV_LIMIT[frequency] ? change(now.value!, base) : null;
}

/** 前年の同じ期間と比べる。日次と週次は、1年前以前7日以内の直近値を使う */
export function yearChange(valued: Point[], i: number, frequency: Frequency): Change | null {
  const now = valued[i];
  if (!now) return null;
  const target = shiftMonths(now.start, -12);
  const near = frequency === 'D' || frequency === 'W';
  for (let k = i - 1; k >= 0; k--) {
    const p = valued[k]!;
    if (p.start > target) continue;
    return p.start === target || (near && daysBetween(p.start, target) <= 7) ? change(now.value!, p) : null;
  }
  return null;
}

export const RANGES = [
  { key: '1m', label: '1か月', months: 1 }, { key: '3m', label: '3か月', months: 3 }, { key: '6m', label: '6か月', months: 6 },
  { key: '1y', label: '1年', months: 12 }, { key: '3y', label: '3年', months: 36 }, { key: '5y', label: '5年', months: 60 },
] as const;
export type RangeKey = (typeof RANGES)[number]['key'];

/** 最新の観測値からさかのぼった範囲を切り出す */
export function sliceRange(points: Point[], key: RangeKey, latest: string): Point[] {
  const from = shiftMonths(latest, -RANGES.find(r => r.key === key)!.months);
  return points.filter(p => p.start >= from && p.start <= latest);
}

/** その期間のデータがそろっているか。短い履歴を「5年」などと見せない */
export function rangeAvailable(points: Point[], key: RangeKey, latest: string): boolean {
  const inside = sliceRange(points, key, latest).filter(p => p.value !== null);
  if (inside.length < 2) return false;
  const i = RANGES.findIndex(r => r.key === key);
  // 1つ短い期間より前にデータがなければ、表示が変わらないため選べない
  return i === 0 || inside[0]!.start < shiftMonths(latest, -RANGES[i - 1]!.months);
}

/** 基準日以前で最も新しい値を100とする。基準日の値がなければnull */
export function rebase(points: Point[], base: string, frequency: Frequency): Point[] | null {
  const b = points.filter(p => p.value !== null && p.start <= base).at(-1);
  if (!b?.value || daysBetween(b.start, base) > PREV_LIMIT[frequency]) return null;
  return points.map(p => ({ ...p, value: p.value === null ? null : (p.value / b.value!) * 100 }));
}

/** 通貨、単位、統計定義が同じ系列どうしだけ、金額のまま比較できる */
export function canCompareRaw(list: Pick<SeriesInfo, 'compareGroup' | 'unit'>[]): boolean {
  const g = list[0]?.compareGroup;
  return !!g && list.every(s => s.compareGroup === g && s.unit === list[0]!.unit);
}

export function toCsv(rows: (string | number | null)[][]): string {
  const cell = (v: string | number | null) => {
    const s = v === null ? '' : String(v);
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return '\uFEFF' + rows.map(r => r.map(cell).join(',')).join('\r\n') + '\r\n';
}
