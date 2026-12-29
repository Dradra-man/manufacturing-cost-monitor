import { shiftMonths } from './calc.ts';
import type { Category, Frequency, SeriesInfo, SourceInfo } from './types.ts';

export const CATEGORIES: [Category, string][] = [
  ['material', '材料費'], ['labor', '人件費'], ['energy', 'エネルギー費'], ['fx', '為替'], ['logistics', '物流費'],
];
export const categoryName = (c: Category) => CATEGORIES.find(x => x[0] === c)![1];
export const FREQUENCY: Record<Frequency, string> = {
  D: '日次', T: '旬次', W: '週次', M: '月次', Q: '四半期', S: '半期', A: '年次',
};
export const STATUS = { ok: '取得済み', provisional: '速報・暫定', missing: '欠測' } as const;

const names = new Intl.DisplayNames('ja', { type: 'region' });
const REGION: Record<string, string> = { WLD: '国際市況', US: '米国', GB: '英国', EU: 'EU（27か国）', HK: '香港', MO: 'マカオ' };
export const regionName = (r: string) => REGION[r] ?? names.of(r) ?? r;
export const seriesLabel = (s: Pick<SeriesInfo, 'name' | 'region'>) => `${s.name}（${regionName(s.region)}）`;
/** 一覧の先頭に置く国・地域 */
export const FOCUS = ['JP', 'CN', 'KR', 'ID'];

export function formatValue(v: number): string {
  const a = Math.abs(v);
  const digits = a >= 100_000 ? 0 : a >= 1000 ? 1 : a >= 1 ? 2 : 4;
  return v.toLocaleString('ja-JP', { maximumFractionDigits: digits });
}

export function formatPeriod(start: string, f: Frequency): string {
  const [y, m, d] = start.split('-') as [string, string, string];
  switch (f) {
    case 'D': case 'W': return `${y}/${m}/${d}`;
    case 'T': return `${y}/${m} ${d === '01' ? '上旬' : d === '11' ? '中旬' : '下旬'}`;
    case 'M': return `${y}/${m}`;
    case 'Q': return `${y} Q${(Number(m) + 2) / 3}`;
    case 'S': return `${y} ${m === '01' ? '上期' : '下期'}`;
    case 'A': return y;
  }
}

export const formatTime = (iso: string | null) => iso
  ? new Date(iso).toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
  : '-';

/** 出典の表示項目。公表日を示さない提供元では、取得した版の年を公表年とする */
export function provenance(s: Pick<SeriesInfo, 'sourceId' | 'sourceUrl' | 'dataset'>, source: Pick<SourceInfo, 'credit'>, published: string | null, fetched: string) {
  const at = (o: Intl.DateTimeFormatOptions, locale = 'en-GB') => new Date(fetched).toLocaleDateString(locale, { timeZone: 'Asia/Tokyo', ...o });
  const year = published?.slice(0, 4) ?? at({ year: 'numeric' });
  return {
    year, yearIsFetched: !published,
    // OECDの利用規約が定める引用形式
    citation: s.sourceId === 'oecd'
      ? `OECD (${year}), ${s.dataset}, OECD Data Explorer, ${s.sourceUrl} (accessed on ${at({ day: 'numeric', month: 'long', year: 'numeric' })})`
      : source.credit,
  };
}

/** 横軸の目盛り。範囲に応じて日、月、年の区切りを選ぶ */
export function timeTicks(from: string, to: string, max: number): { date: string; label: string }[] {
  const days = (Date.parse(to) - Date.parse(from)) / 86_400_000;
  if (days <= 62) {
    const step = Math.max(1, Math.ceil(days / max));
    return Array.from({ length: Math.floor(days / step) + 1 }, (_, i) => {
      const date = new Date(Date.parse(from) + i * step * 86_400_000).toISOString().slice(0, 10);
      return { date, label: `${Number(date.slice(5, 7))}/${Number(date.slice(8))}` };
    });
  }
  const step = [1, 2, 3, 6, 12, 24, 60].find(s => days / 30.4 / s <= max) ?? 120;
  const out: { date: string; label: string }[] = [];
  const month = Math.floor((Number(from.slice(5, 7)) - 1) / step) * step + 1;
  for (let d = `${from.slice(0, 4)}-${String(Math.min(month, 12)).padStart(2, '0')}-01`; d <= to; d = shiftMonths(d, step)) {
    if (d >= from) out.push({ date: d, label: step >= 12 ? d.slice(0, 4) : `${d.slice(0, 4)}/${d.slice(5, 7)}` });
  }
  return out;
}
