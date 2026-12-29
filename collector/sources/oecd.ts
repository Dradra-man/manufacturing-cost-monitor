import { parsePeriod } from '../period.ts';
import type { Collected, Observation, Series, Source } from '../types.ts';
import { alpha3to2, fetchText, parseCsvRecords, toNumber } from '../util.ts';

// 利用条件と採否の判断は docs/oecd_compliance.md。データセットを追加するときは、メタデータで第三者の権利を確認する
const DATASET = 'Hourly earnings';
const API = 'https://sdmx.oecd.org/public/rest/data/OECD.SDD.TPS,DSD_EAR@DF_HOU_EAR,1.0/.EAR.IX.Y.C.S1.Q?startPeriod=2005-Q1&format=csvfile';
const PAGE = 'https://data-explorer.oecd.org/vis?df[ds]=dsDisseminateFinalDMZ&df[id]=DSD_EAR%40DF_HOU_EAR&df[ag]=OECD.SDD.TPS';
const COLUMNS = ['REF_AREA', 'UNIT_MEASURE', 'TIME_PERIOD', 'OBS_VALUE', 'OBS_STATUS', 'UNIT_MULT', 'ADJUSTMENT', 'ACTIVITY', 'FREQ', 'BASE_PER'];

export const oecd: Source = {
  id: 'oecd', name: 'OECD', homeUrl: 'https://www.oecd.org/en/data.html', dataset: DATASET,
  license: 'OECD Terms and Conditions「3. Data」。商用を含め再利用可、データセットごとの引用表記が必要。本サイトはOECDの承認や推奨を受けたものではない',
  credit: '出典: OECD Data Explorer', allowLink: true, intervalDays: 7, minHours: 24,
  async collect(): Promise<Collected> {
    const series = new Map<string, Series>(), observations: Observation[] = [];
    for (const r of parseCsvRecords(await fetchText(API), COLUMNS)) {
      if (r.FREQ !== 'Q' || r.ADJUSTMENT !== 'Y' || r.ACTIVITY !== 'C') continue;
      const region = alpha3to2(r.REF_AREA!); // OECD、G7などの集計は対象外
      if (!region || !r.OBS_VALUE) continue;
      if (r.UNIT_MEASURE !== 'IX' || r.BASE_PER !== '2015') throw new Error(`賃金指数の基準が変わった: ${r.UNIT_MEASURE} ${r.BASE_PER}`);
      if (r.UNIT_MULT && r.UNIT_MULT !== '0') throw new Error(`桁の倍率が変わった: ${r.UNIT_MULT}`);
      const id = `oecd.wage_index.${region}`;
      if (!series.has(id)) {
        series.set(id, {
          id, indicatorId: 'oecd_wage_index', name: '製造業 時間当たり賃金指数', category: 'labor', region, valueType: 'index',
          unit: '指数', currency: null, basePeriod: '2015年=100', frequency: 'Q', compareGroup: null,
          definition: '製造業の時間当たり賃金指数（名目、季節調整済み）', sourceUrl: PAGE, sourceCode: `DF_HOU_EAR/${r.REF_AREA}/Q/Y/C`,
        });
      }
      observations.push({
        seriesId: id, start: parsePeriod(r.TIME_PERIOD!), value: toNumber(r.OBS_VALUE),
        status: r.OBS_STATUS === 'P' || r.OBS_STATUS === 'E' ? 'provisional' : 'ok', publishedAt: null,
      });
    }
    if (!observations.length) throw new Error('賃金指数の取得件数が0件');
    return { series: [...series.values()], observations, warnings: [] };
  },
};
