import { parsePeriod } from '../period.ts';
import type { Collected, Frequency, Observation, Series, Source } from '../types.ts';
import { fetchJson, sleep } from '../util.ts';

const API = 'https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data';

type Def = Pick<Series, 'name' | 'category' | 'valueType' | 'unit' | 'currency' | 'basePeriod' | 'frequency' | 'definition'> & {
  key: string; dataset: string; filters: Record<string, string>; comparable: boolean;
};
const index = (base: string) => ({ valueType: 'index' as const, unit: '指数', currency: null, basePeriod: base, comparable: false });
const eur = (unit: string) => ({ valueType: 'price' as const, unit, currency: 'EUR', basePeriod: null, comparable: true });

const ppi = (key: string, nace: string, name: string): Def => ({
  key, name, category: 'material', ...index('2021年=100'), frequency: 'M', dataset: 'sts_inppd_m',
  filters: { nace_r2: nace, s_adj: 'NSA', unit: 'I21', indic_bt: 'PRC_PRR_DOM' },
  definition: `生産者物価指数（国内市場向け、季節調整なし）。産業分類 NACE ${nace}`,
});
const transport = (key: string, nace: string, name: string): Def => ({
  key, name, category: 'logistics', ...index('2021年=100'), frequency: 'Q', dataset: 'sts_sepp_q',
  filters: { nace_r2: nace, s_adj: 'NSA', unit: 'I21', indic_bt: 'PRC_PRR' },
  definition: `サービス生産者物価指数（季節調整なし）。産業分類 NACE ${nace}。旅客を含む場合がある`,
});

const DEFS: Def[] = [
  {
    key: 'power_industry', name: '工業用電力価格', category: 'energy', ...eur('EUR/kWh'), frequency: 'S', dataset: 'nrg_pc_205',
    filters: { nrg_cons: 'MWH2000-19999', tax: 'X_TAX', currency: 'EUR', unit: 'KWH' },
    definition: '非家庭用電力価格。年間使用量2,000〜19,999MWhの需要家、税・賦課金を除く',
  },
  {
    key: 'gas_industry', name: '工業用ガス価格', category: 'energy', ...eur('EUR/kWh'), frequency: 'S', dataset: 'nrg_pc_203',
    filters: { nrg_cons: 'GJ10000-99999', tax: 'X_TAX', currency: 'EUR', unit: 'KWH' },
    definition: '非家庭用ガス価格。年間使用量10,000〜99,999GJの需要家、税・賦課金を除く',
  },
  {
    key: 'labor_cost', name: '製造業 時間当たり労働コスト', category: 'labor', ...eur('EUR/時'), frequency: 'A', dataset: 'lc_lci_lev',
    filters: { nace_r2: 'C', unit: 'EUR', lcstruct: 'D1_D4_MD5' },
    definition: '製造業（NACE C）の時間当たり総労働コスト。賃金のほか社会保険料等の雇用主負担を含む',
  },
  {
    key: 'labor_cost_index', name: '製造業 労働コスト指数', category: 'labor', ...index('2020年=100'), frequency: 'Q', dataset: 'lc_lci_r2_q',
    filters: { nace_r2: 'C', s_adj: 'NSA', unit: 'I20', lcstruct: 'D1_D4_MD5' },
    definition: '製造業（NACE C）の時間当たり労働コスト指数（名目、季節調整なし）',
  },
  {
    key: 'minimum_wage', name: '最低賃金（月額）', category: 'labor', ...eur('EUR/月'), frequency: 'S', dataset: 'earn_mw_cur',
    filters: { currency: 'EUR' }, definition: '各国の法定最低賃金の月額（税引前、EUR換算）。1月1日または7月1日時点',
  },
  ppi('ppi_steel', 'C241', '鉄鋼 生産者物価'),
  ppi('ppi_resin', 'C2016', '一次プラスチック 生産者物価'),
  ppi('ppi_paper', 'C171', 'パルプ・紙・板紙 生産者物価'),
  ppi('ppi_aluminum', 'C2442', 'アルミニウム 生産者物価'),
  transport('land_transport', 'H49', '陸運 サービス価格'),
  transport('water_transport', 'H50', '水運 サービス価格'),
  transport('air_transport', 'H51', '航空運輸 サービス価格'),
];

interface JsonStat {
  label: string;
  id: string[]; size: number[]; value: Record<string, number>; status?: Record<string, string>;
  dimension: Record<string, { category: { index: Record<string, number> } }>;
}

export function* cells(j: JsonStat): Generator<{ dims: Record<string, string>; value: number; flag: string }> {
  const codes = j.id.map(d => Object.entries(j.dimension[d]!.category.index).sort((a, b) => a[1] - b[1]).map(e => e[0]));
  for (const [k, value] of Object.entries(j.value)) {
    if (value === null) continue;
    let n = Number(k);
    const dims: Record<string, string> = {};
    for (let i = j.id.length - 1; i >= 0; i--) {
      dims[j.id[i]!] = codes[i]![n % j.size[i]!]!;
      n = Math.floor(n / j.size[i]!);
    }
    yield { dims, value, flag: j.status?.[k] ?? '' };
  }
}

// 商用で再利用できるのは EU、EFTA、加盟候補国のデータだけ（英国、米国、コソボ等は対象外）
const REUSABLE = new Set([
  'AT', 'BE', 'BG', 'CY', 'CZ', 'DE', 'DK', 'EE', 'ES', 'FI', 'FR', 'GR', 'HR', 'HU', 'IE', 'IT', 'LT', 'LU', 'LV', 'MT', 'NL', 'PL', 'PT', 'RO', 'SE', 'SI', 'SK',
  'CH', 'IS', 'LI', 'NO',
  'AL', 'BA', 'GE', 'MD', 'ME', 'MK', 'RS', 'TR', 'UA',
]);

export function region(geo: string): string | null {
  if (geo === 'EU27_2020') return 'EU'; // 旧加盟国ベースの集計は除く
  const code = geo === 'EL' ? 'GR' : geo;
  return REUSABLE.has(code) ? code : null;
}

const FREQ: Record<string, Frequency> = { M: 'M', Q: 'Q', S: 'S', A: 'A' };

export const eurostat: Source = {
  id: 'eurostat', name: 'Eurostat', homeUrl: 'https://ec.europa.eu/eurostat', dataset: 'Eurostat database',
  license: '商用を含め再利用可（EU、EFTA、加盟候補国のデータ。出典表示が必要）', credit: '出典: Eurostat', allowLink: true, intervalDays: 7,
  async collect(): Promise<Collected> {
    const series = new Map<string, Series>(), observations: Observation[] = [];
    for (const d of DEFS) {
      const q = new URLSearchParams({ format: 'JSON', lang: 'EN', sinceTimePeriod: '2005', ...d.filters });
      const j: JsonStat = await fetchJson(`${API}/${d.dataset}?${q}`);
      let count = 0;
      for (const { dims, value, flag } of cells(j)) {
        if (FREQ[dims.freq!] !== d.frequency) throw new Error(`${d.dataset} の頻度が変わった: ${dims.freq}`);
        for (const [k, v] of Object.entries(d.filters)) if (dims[k] !== v) throw new Error(`${d.dataset} の絞り込みが効いていない: ${k}`);
        const r = region(dims.geo!);
        if (!r) continue;
        const id = `eurostat.${d.key}.${r}`;
        if (!series.has(id)) {
          const { key, dataset, filters, comparable, ...common } = d;
          series.set(id, {
            ...common, id, indicatorId: `es_${key}`, region: r, compareGroup: comparable ? `eurostat.${key}` : null,
            sourceUrl: `https://ec.europa.eu/eurostat/databrowser/view/${dataset}/default/table`,
            dataset: `${j.label}（${dataset}）`,
            sourceCode: `${dataset}/${Object.values(filters).join('/')}/${dims.geo}`,
          });
        }
        // 価格がない期間を0で返すことがある。実際の価格ではないので欠測にする
        const absent = d.valueType === 'price' && value <= 0;
        observations.push({
          seriesId: id, start: parsePeriod(dims.time!), value: absent ? null : value,
          status: absent ? 'missing' : /[pe]/.test(flag) ? 'provisional' : 'ok', publishedAt: null,
        });
        count++;
      }
      if (!count) throw new Error(`${d.dataset} (${d.key}) の取得件数が0件`);
      await sleep(300);
    }
    return { series: [...series.values()], observations, warnings: [] };
  },
};
