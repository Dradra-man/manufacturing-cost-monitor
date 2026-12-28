import { unzipSync } from 'fflate';
import { parsePeriod } from '../period.ts';
import type { Category, Collected, Observation, Series, Source } from '../types.ts';
import { fetchBytes, parseCsv, toNumber } from '../util.ts';

// APIは「サービス公開時の連絡」が利用条件のため使わず、公式の一括ダウンロードファイルを使う
const BASE = 'https://www.stat-search.boj.or.jp/info';
const PAGE = `${BASE}/dload.html`;

type Item = [code: string, officialName: string, key: string, name: string, category: Category];
const FILES: { zip: string; group: string; label: string; items: Item[] }[] = [
  {
    zip: 'cgpi_m_jp.zip', group: '企業物価指数 2020年基準/国内企業物価指数', label: '国内企業物価指数（企業間取引の価格、消費税込み）',
    items: [
      ['PRCG20_2200950006', '熱延広幅帯鋼', 'steel_hot', '熱延広幅帯鋼', 'material'],
      ['PRCG20_2200950013', '冷延広幅帯鋼', 'steel_cold', '冷延広幅帯鋼', 'material'],
      ['PRCG20_2200950019', '亜鉛めっき鋼板', 'steel_galv', '亜鉛めっき鋼板', 'material'],
      ['PRCG20_2200950016', 'ステンレス冷延鋼板', 'stainless_cold', 'ステンレス冷延鋼板', 'material'],
      ['PRCG20_2201050011', '銅伸銅品', 'copper_product', '銅伸銅品', 'material'],
      ['PRCG20_2201050013', 'アルミ圧延製品', 'aluminum_rolled', 'アルミ圧延製品', 'material'],
      ['PRCG20_2200550025', '塩化ビニル樹脂', 'resin_pvc', '塩化ビニル樹脂（PVC）', 'material'],
      ['PRCG20_2200550024', 'ポリプロピレン', 'resin_pp', 'ポリプロピレン（PP）', 'material'],
      ['PRCG20_2200550022', 'ポリエチレン', 'resin_pe', 'ポリエチレン（PE）', 'material'],
      ['PRCG20_2200550023', 'ポリスチレン', 'resin_ps', 'ポリスチレン（PS）', 'material'],
      ['PRCG20_2200550026', 'ポリアミド樹脂', 'resin_pa', 'ポリアミド樹脂（PA）', 'material'],
      ['PRCG20_2200550028', 'ポリカーボネート', 'resin_pc', 'ポリカーボネート（PC）', 'material'],
      ['PRCG20_2200550016', 'アクリロニトリル', 'acrylonitrile', 'アクリロニトリル（ABS原料）', 'material'],
      ['PRCG20_2200550020', '合成ゴム', 'rubber_synthetic', '合成ゴム', 'material'],
      ['PRCG20_2200450010', '段ボール', 'corrugated', '段ボール', 'material'],
      ['PRCG20_2200450014', '段ボール箱', 'corrugated_box', '段ボール箱', 'material'],
      ['PRCG20_2200650006', 'Ａ重油', 'fuel_a', 'A重油', 'energy'],
      ['PRCG20_2200650007', 'Ｂ重油・Ｃ重油', 'fuel_c', 'B重油・C重油', 'energy'],
      ['PRCG20_2200650005', '軽油', 'diesel', '軽油', 'energy'],
      ['PRCG20_2202250001', '事業用電力', 'power_business', '事業用電力', 'energy'],
      ['PRCG20_2202250002', '都市ガス', 'city_gas', '都市ガス', 'energy'],
    ],
  },
  {
    zip: 'sppi_m_jp.zip', group: '企業向けサービス価格指数 2020年基準', label: '企業向けサービス価格指数（企業間取引の価格、消費税込み）',
    items: [
      ['PRCS20_5200750001', '外航貨物輸送（除外航タンカー）', 'ocean', '外航貨物輸送（除タンカー）', 'logistics'],
      ['PRCS20_5200730002', '内航貨物輸送', 'coastal', '内航貨物輸送', 'logistics'],
      ['PRCS20_5200850001', '国際航空貨物輸送', 'air_intl', '国際航空貨物輸送', 'logistics'],
      ['PRCS20_5200630002', '道路貨物輸送', 'road', '道路貨物輸送', 'logistics'],
      ['PRCS20_5200630001', '鉄道貨物輸送', 'rail', '鉄道貨物輸送', 'logistics'],
    ],
  },
];

export const boj: Source = {
  id: 'boj', name: '日本銀行', homeUrl: 'https://www.stat-search.boj.or.jp/',
  license: '出所の明記により転載可（商用目的は事前相談が必要）', credit: '出所: 日本銀行「企業物価指数」「企業向けサービス価格指数」',
  // サイトへのリンク設定時は日銀への連絡を求められるため、URLは文字で表示する
  allowLink: false, intervalDays: 7,
  async collect(): Promise<Collected> {
    const series: Series[] = [], observations: Observation[] = [];
    for (const { zip, group, label, items } of FILES) {
      const csv = Object.entries(unzipSync(await fetchBytes(`${BASE}/${zip}`))).find(([n]) => n.endsWith('.csv'))?.[1];
      if (!csv) throw new Error(`${zip} にCSVがない`);
      const [head, ...rows] = parseCsv(new TextDecoder('shift_jis').decode(csv));
      const periods = head!.slice(3).map(p => (p ? parsePeriod(p) : null));
      const byCode = new Map(rows.map(r => [r[0]!, r]));
      for (const [code, official, key, name, category] of items) {
        const row = byCode.get(code);
        const actual = row?.[2]?.split('/').at(-1)?.replace(/^_+/, '');
        if (!row || row[1] !== group || actual !== official) throw new Error(`系列が変わった: ${code} ${official} -> ${row?.[1]} ${actual}`);
        const id = `boj.${key}`;
        series.push({
          id, indicatorId: `jp_${key}`, name, category, region: 'JP', valueType: 'index', unit: '指数', currency: null,
          basePeriod: '2020年=100', frequency: 'M', definition: `${label}。品目: ${official}。直近の値は後日改定されることがある`,
          compareGroup: null, sourceUrl: PAGE, sourceCode: code,
        });
        periods.forEach((start, i) => {
          const v = row[i + 3];
          if (start && v) observations.push({ seriesId: id, start, value: toNumber(v), status: 'ok', publishedAt: null });
        });
      }
    }
    return { series, observations, warnings: [] };
  },
};
