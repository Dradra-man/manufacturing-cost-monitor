import { parsePeriod } from '../period.ts';
import type { Collected, Observation, Series, Source } from '../types.ts';
import { alpha3to2, fetchText, parseCsvRecords, toNumber } from '../util.ts';

const API = 'https://sdmx.oecd.org/public/rest/data';
const URL_PAGE = 'https://data-explorer.oecd.org/';
const COLUMNS = ['REF_AREA', 'UNIT_MEASURE', 'TIME_PERIOD', 'OBS_VALUE', 'OBS_STATUS', 'UNIT_MULT'];

export const oecd: Source = {
  id: 'oecd', name: 'OECD', homeUrl: 'https://www.oecd.org/en/data.html',
  license: '商用を含め再利用可（出典表示が必要）', credit: '出典: OECD Data Explorer', allowLink: true, intervalDays: 7,
  async collect(): Promise<Collected> {
    const series = new Map<string, Series>(), observations: Observation[] = [];
    const add = (r: Record<string, string>, make: (region: string) => Omit<Series, 'region' | 'sourceUrl' | 'category' | 'compareGroup'>) => {
      const region = alpha3to2(r.REF_AREA!); // OECD、G7などの集計は対象外
      if (!region || !r.OBS_VALUE) return;
      if (r.UNIT_MULT && r.UNIT_MULT !== '0') throw new Error(`桁の倍率が変わった: ${r.UNIT_MULT}`);
      const s = make(region);
      if (!series.has(s.id)) series.set(s.id, { ...s, region, category: 'labor', compareGroup: null, sourceUrl: URL_PAGE });
      observations.push({
        seriesId: s.id, start: parsePeriod(r.TIME_PERIOD!), value: toNumber(r.OBS_VALUE),
        status: r.OBS_STATUS === 'P' || r.OBS_STATUS === 'E' ? 'provisional' : 'ok', publishedAt: null,
      });
    };

    const wages = parseCsvRecords(
      await fetchText(`${API}/OECD.SDD.TPS,DSD_EAR@DF_HOU_EAR,1.0/.EAR.IX.Y.C.S1.Q?startPeriod=2005-Q1&format=csvfile`),
      [...COLUMNS, 'ADJUSTMENT', 'ACTIVITY', 'FREQ', 'BASE_PER']);
    for (const r of wages) {
      if (r.FREQ !== 'Q' || r.ADJUSTMENT !== 'Y' || r.ACTIVITY !== 'C') continue;
      if (r.UNIT_MEASURE !== 'IX' || r.BASE_PER !== '2015') throw new Error(`賃金指数の基準が変わった: ${r.UNIT_MEASURE} ${r.BASE_PER}`);
      add(r, region => ({
        id: `oecd.wage_index.${region}`, indicatorId: 'oecd_wage_index', name: '製造業 時間当たり賃金指数', valueType: 'index',
        unit: '指数', currency: null, basePeriod: '2015年=100', frequency: 'Q',
        definition: '製造業の時間当たり賃金指数（名目、季節調整済み）', sourceCode: `DF_HOU_EAR/${r.REF_AREA}/Q/Y/C`,
      }));
    }
    const wageCount = observations.length;
    const minimum = parseCsvRecords(
      await fetchText(`${API}/OECD.ELS.SAE,DSD_EARNINGS@MW_CURP,1.0/all?startPeriod=2005&format=csvfile`), [...COLUMNS, 'PAY_PERIOD']);
    for (const r of minimum) {
      if (r.PAY_PERIOD !== 'H') continue;
      add(r, region => ({
        id: `oecd.minimum_wage.${region}`, indicatorId: 'oecd_minimum_wage', name: '最低賃金（時間額）', valueType: 'price',
        unit: `${r.UNIT_MEASURE}/時`, currency: r.UNIT_MEASURE!, basePeriod: null, frequency: 'A',
        definition: '法定最低賃金の時間額（名目、現地通貨）。年途中の改定は年平均等で反映される場合がある',
        sourceCode: `MW_CURP/${r.REF_AREA}/H`,
      }));
    }
    if (!wageCount || observations.length === wageCount) throw new Error('賃金指数または最低賃金の取得件数が0件');
    return { series: [...series.values()], observations, warnings: [] };
  },
};
