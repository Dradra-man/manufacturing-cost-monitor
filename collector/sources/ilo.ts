import { parsePeriod } from '../period.ts';
import type { Collected, Observation, Series, Source } from '../types.ts';
import { alpha3to2, fetchText, parseCsvRecords, toNumber } from '../util.ts';

const API = 'https://rplumber.ilo.org/data/indicator/';
/** 現地通貨建ても保持する国 */
const LOCAL: Record<string, string> = {
  JP: 'JPY', CN: 'CNY', KR: 'KRW', ID: 'IDR', US: 'USD', DE: 'EUR', TH: 'THB', VN: 'VND', IN: 'INR', MY: 'MYR', PH: 'PHP', MX: 'MXN',
};
const DATASETS = [
  {
    key: 'wage_mfg', code: 'EAR_EMTA_SEX_ECO_CUR_NB_A', query: { sex: 'SEX_T', classif1: 'ECO_ISIC4_C' }, currencyColumn: 'classif2',
    name: '製造業 平均月収', definition: '製造業（ISIC C）雇用者の平均月収。国により調査方法と対象範囲が異なる',
  },
  {
    key: 'minimum_wage', code: 'EAR_INEE_CUR_NB_A', query: {}, currencyColumn: 'classif1',
    name: '最低賃金（月額）', definition: '法定最低賃金の月額。国内で複数の額がある国は、ILOが定めた代表値',
  },
];

export const ilo: Source = {
  id: 'ilo', name: 'ILOSTAT', homeUrl: 'https://ilostat.ilo.org/', dataset: 'ILOSTAT',
  license: 'CC BY 4.0', credit: '出典: International Labour Organization, ILOSTAT', allowLink: true, intervalDays: 30,
  async collect(): Promise<Collected> {
    const series = new Map<string, Series>(), observations: Observation[] = [], unknown = new Set<string>();
    for (const d of DATASETS) {
      const q = new URLSearchParams({ id: d.code, ...d.query, timefrom: '2005', format: '.csv' } as Record<string, string>);
      const seen = new Set<string>();
      for (const r of parseCsvRecords(await fetchText(`${API}?${q}`), ['ref_area', 'time', 'obs_value', d.currencyColumn])) {
        const kind = r[d.currencyColumn];
        if (kind !== 'CUR_TYPE_USD' && kind !== 'CUR_TYPE_LCU') continue;
        const region = alpha3to2(r.ref_area!);
        if (!region) { if (!/^X\d/.test(r.ref_area!)) unknown.add(r.ref_area!); continue; }
        const usd = kind === 'CUR_TYPE_USD';
        const currency = usd ? 'USD' : LOCAL[region];
        if (!currency || (!usd && region === 'US') || !r.obs_value) continue;
        const id = `ilo.${d.key}_${usd ? 'usd' : 'local'}.${region}`;
        const at = `${id}@${r.time}`;
        if (seen.has(at)) throw new Error(`同じ年の値が重複: ${at}`);
        seen.add(at);
        if (!series.has(id)) {
          series.set(id, {
            id, indicatorId: `ilo_${d.key}_${usd ? 'usd' : 'local'}`, name: `${d.name}（${usd ? 'USD換算' : '現地通貨'}）`,
            category: 'labor', region, valueType: 'price', unit: `${currency}/月`, currency, basePeriod: null, frequency: 'A',
            definition: d.definition + (usd ? '。USD換算はILOによる' : ''),
            // 国ごとに調査方法が異なるため、賃金の金額どうしは比較対象にしない
            compareGroup: null, sourceUrl: 'https://ilostat.ilo.org/data/', dataset: `ILOSTAT ${d.code}`, sourceCode: `${d.code}/${kind}/${r.ref_area}`,
          });
        }
        observations.push({ seriesId: id, start: parsePeriod(r.time!), value: toNumber(r.obs_value), status: 'ok', publishedAt: null });
      }
      if (!seen.size) throw new Error(`${d.code} の取得件数が0件`);
    }
    return { series: [...series.values()], observations, warnings: unknown.size ? [`国コード表にない地域を除外: ${[...unknown].join(', ')}`] : [] };
  },
};
