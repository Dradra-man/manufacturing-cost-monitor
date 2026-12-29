import { makeDate } from '../period.ts';
import type { Category, Collected, CollectContext, Observation, Series, Source } from '../types.ts';
import { fetchJson, toNumber } from '../util.ts';

const API = 'https://api.bls.gov/publicAPI/v2/timeseries/data/';
// [系列コード, ID, 名称, カテゴリー, 公式名称, 指数の基準（nullは実額）]
const ITEMS: [string, string, string, Category, string, string | null][] = [
  ['WPU101', 'steel', '鉄鋼 生産者物価', 'material', 'PPI Commodity: Iron and Steel', '1982年=100'],
  ['WPU102501', 'aluminum_mill', 'アルミ圧延品 生産者物価', 'material', 'PPI Commodity: Aluminum Mill Shapes', '1982年=100'],
  ['WPU102502', 'copper_mill', '銅・黄銅圧延品 生産者物価', 'material', 'PPI Commodity: Copper and Brass Mill Shapes', '1982年=100'],
  ['WPU0662', 'resin', '熱可塑性樹脂 生産者物価', 'material', 'PPI Commodity: Thermoplastic Resins and Plastics Materials', '1982年=100'],
  ['WPU0913', 'paper', '紙 生産者物価', 'material', 'PPI Commodity: Paper', '1982年=100'],
  ['WPU0543', 'power_industry', '産業用電力 生産者物価', 'energy', 'PPI Commodity: Industrial Electric Power', '1982年=100'],
  ['PCU483111483111', 'ocean', '外航海運 生産者物価', 'logistics', 'PPI Industry: Deep Sea Freight Transportation', '1988年6月=100'],
  ['PCU4841214841212', 'truck', '長距離トラック（貸切） 生産者物価', 'logistics', 'PPI Industry: General Freight Trucking, Long-Distance, Truckload', '1992年6月=100'],
  ['CES3000000003', 'wage', '製造業 平均時給', 'labor', 'Average Hourly Earnings of All Employees, Manufacturing（季節調整済み）', null],
];

export const bls: Source = {
  id: 'bls', name: '米国労働統計局（BLS）', homeUrl: 'https://www.bls.gov/', dataset: 'BLS Public Data',
  license: 'パブリックドメイン。出典と取得日の表示が必要',
  credit: '出典: U.S. Bureau of Labor Statistics. BLS.gov cannot vouch for the data or analyses derived from these data after the data have been retrieved from BLS.gov.',
  allowLink: true, intervalDays: 7,
  async collect(ctx: CollectContext): Promise<Collected> {
    const year = Number(ctx.today.slice(0, 4));
    // キーなしでは1回10年分まで。初回だけ20年分を取得する
    const windows = [[year - 9, year]];
    if (!ctx.knownPeriods('bls.steel').length) windows.unshift([year - 19, year - 10]);
    const observations: Observation[] = [], warnings: string[] = [];
    const names = new Map(ITEMS.map(i => [i[0], `bls.${i[1]}`]));
    for (const [from, to] of windows) {
      const j = await fetchJson(API, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ seriesid: ITEMS.map(i => i[0]), startyear: String(from), endyear: String(to) }),
      });
      if (j.status !== 'REQUEST_SUCCEEDED') throw new Error(`BLS API: ${j.status} ${(j.message ?? []).join(' ')}`);
      for (const s of j.Results.series) {
        const seriesId = names.get(s.seriesID)!;
        if (!s.data.length) throw new Error(`系列にデータがない: ${s.seriesID}`);
        for (const d of s.data) {
          const m = /^M(0[1-9]|1[0-2])$/.exec(d.period);
          if (!m) continue; // M13は年平均
          const missing = d.value === '-';
          const provisional = d.footnotes.some((f: { code?: string }) => f.code === 'P');
          observations.push({
            seriesId, start: makeDate(+d.year, +m[1]!, 1), value: missing ? null : toNumber(d.value),
            status: missing ? 'missing' : provisional ? 'provisional' : 'ok', publishedAt: null,
          });
        }
      }
    }
    const series: Series[] = ITEMS.map(([code, key, name, category, official, base]) => ({
      id: `bls.${key}`, indicatorId: `us_${key}`, name, category, region: 'US', valueType: base ? 'index' : 'price',
      unit: base ? '指数' : 'USD/時', currency: base ? null : 'USD', basePeriod: base, frequency: 'M',
      definition: `${official}。直近の値は速報で、後日改定される`, compareGroup: null,
      sourceUrl: `https://data.bls.gov/timeseries/${code}`, sourceCode: code,
      dataset: code.startsWith('CES') ? 'Current Employment Statistics (CES)' : 'Producer Price Index (PPI)',
    }));
    return { series, observations, warnings };
  },
};
