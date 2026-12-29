import * as XLSX from 'xlsx';
import type { Collected, Observation, Source } from '../types.ts';
import { fetchBytes, fetchText, toNumber } from '../util.ts';

const PAGE = 'https://www.mhlw.go.jp/stf/seisakunitsuite/bunya/koyou_roudou/roudoukijun/minimumichiran/index.html';

/** 「平成14年度」「令和元年度」を西暦にする */
export function fiscalYear(label: string): number | null {
  const m = /^(平成|令和)(元|\d+)年度?$/.exec(label.normalize('NFKC').replace(/\s/g, ''));
  if (!m) return null;
  return (m[1] === '平成' ? 1988 : 2018) + (m[2] === '元' ? 1 : Number(m[2]));
}

export const mhlw: Source = {
  id: 'mhlw', name: '厚生労働省', homeUrl: 'https://www.mhlw.go.jp/', dataset: '地域別最低賃金の全国一覧',
  license: '公共データ利用規約（PDL1.0）', credit: '出典: 厚生労働省「地域別最低賃金の全国一覧」を加工して作成', allowLink: true, intervalDays: 30,
  async collect(): Promise<Collected> {
    const links = [...new Set([...(await fetchText(PAGE)).matchAll(/href="([^"]+\.xlsx)"/g)].map(m => new URL(m[1]!, PAGE).href))];
    for (const url of links) {
      const book = XLSX.read(await fetchBytes(url));
      const rows = XLSX.utils.sheet_to_json<unknown[]>(book.Sheets[book.SheetNames[0]!]!, { header: 1, raw: false });
      const head = rows.find(r => r[0] === '年度'), avg = rows.find(r => String(r[0] ?? '').startsWith('全国加重平均'));
      if (!head || !avg) continue; // 掲載されている別のExcel
      const observations: Observation[] = [];
      head.forEach((label, i) => {
        const y = typeof label === 'string' ? fiscalYear(label) : null;
        if (y && avg[i]) observations.push({ seriesId: 'mhlw.minimum_wage', start: `${y}-01-01`, value: toNumber(String(avg[i])), status: 'ok', publishedAt: null });
      });
      return {
        series: [{
          id: 'mhlw.minimum_wage', indicatorId: 'jp_minimum_wage', name: '最低賃金（全国加重平均）', category: 'labor', region: 'JP',
          valueType: 'price', unit: '円/時', currency: 'JPY', basePeriod: null, frequency: 'A',
          definition: '地域別最低賃金の全国加重平均額。年度ごとの改定額で、発効日は都道府県により異なる（多くは10月以降）',
          compareGroup: null, sourceUrl: PAGE, sourceCode: '全国加重平均額',
        }],
        observations, warnings: [],
      };
    }
    throw new Error('最低賃金の年度別一覧Excelが見つからない');
  },
};
