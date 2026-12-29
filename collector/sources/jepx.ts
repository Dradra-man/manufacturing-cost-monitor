import type { Collected, CollectContext, Observation, Series, Source } from '../types.ts';
import { fetchText, parseCsv, sleep, toNumber } from '../util.ts';

const PAGE = 'https://www.jepx.jp/electricpower/market-data/spot/';
const FIRST_YEAR = 2016;
const AREAS: [string, string, string][] = [
  ['system', 'システムプライス', 'システムプライス'],
  ...(['hokkaido:北海道', 'tohoku:東北', 'tokyo:東京', 'chubu:中部', 'hokuriku:北陸', 'kansai:関西', 'chugoku:中国', 'shikoku:四国', 'kyushu:九州']
    .map(s => { const [k, n] = s.split(':') as [string, string]; return [k, `エリアプライス${n}`, `${n}エリア`] as [string, string, string]; })),
];

/** 30分ごとの48コマがそろった日だけ、単純平均を求める */
export function dailyMeans(csv: string): { means: Map<string, [string, number][]>; incomplete: string[] } {
  const [head, ...rows] = parseCsv(csv);
  const cols = AREAS.map(([key, label]) => {
    const i = head!.findIndex(h => h === `${label}(円/kWh)`);
    if (i < 0) throw new Error(`列が見つからない: ${label}`);
    return [key, i] as const;
  });
  const days = new Map<string, string[][]>();
  for (const r of rows) if (/^\d{4}\/\d{2}\/\d{2}$/.test(r[0]!)) (days.get(r[0]!) ?? days.set(r[0]!, []).get(r[0]!)!).push(r);
  const means = new Map<string, [string, number][]>(), incomplete: string[] = [];
  for (const [day, slots] of days) {
    const date = day.replaceAll('/', '-');
    if (new Set(slots.map(s => s[1])).size !== 48 || slots.length !== 48) { incomplete.push(date); continue; }
    const out: [string, number][] = [];
    for (const [key, i] of cols) {
      if (slots.every(s => s[i])) out.push([key, Math.round(slots.reduce((a, s) => a + toNumber(s[i]!), 0) / 48 * 100) / 100]);
    }
    means.set(date, out);
  }
  return { means, incomplete };
}

export const jepx: Source = {
  id: 'jepx', name: '日本卸電力取引所（JEPX）', homeUrl: 'https://www.jepx.jp/', dataset: 'スポット市場取引結果',
  license: '出所の明示により利用可', credit: '出所: 日本卸電力取引所（JEPX）スポット市場取引結果。日平均は本サイトで算出',
  allowLink: true, intervalDays: 1,
  async collect(ctx: CollectContext): Promise<Collected> {
    const [y, m] = ctx.today.split('-').map(Number) as [number, number];
    const current = m >= 4 ? y : y - 1;
    // 年度の切り替わり直後は前年度分も確認する
    const from = ctx.knownPeriods('jepx.system').length ? (m === 4 ? current - 1 : current) : FIRST_YEAR;
    const observations: Observation[] = [], warnings: string[] = [];
    for (let year = from; year <= current; year++) {
      const csv = await fetchText(`https://www.jepx.jp/market/excel/spot_${year}.csv`, undefined, 'shift_jis');
      const { means, incomplete } = dailyMeans(csv);
      for (const [start, values] of means) {
        for (const [key, value] of values) observations.push({ seriesId: `jepx.${key}`, start, value, status: 'ok', publishedAt: null });
      }
      if (incomplete.length) warnings.push(`48コマがそろわず除外した日: ${incomplete.join(', ')}`);
      if (year < current) await sleep(1000);
    }
    const series: Series[] = AREAS.map(([key, label, name]) => ({
      id: `jepx.${key}`, indicatorId: `jepx_${key}`, name: `電力スポット ${name}`, category: 'energy', region: 'JP', valueType: 'price',
      unit: '円/kWh', currency: 'JPY', basePeriod: null, frequency: 'D',
      definition: '卸電力のスポット（一日前）市場。30分ごと48コマの単純平均。小売の電気料金ではない', compareGroup: 'jepx.spot',
      sourceUrl: PAGE, sourceCode: label,
    }));
    return { series, observations, warnings };
  },
};
