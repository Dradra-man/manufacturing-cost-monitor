import { makeDate } from '../period.ts';
import type { Category, Collected, CollectContext, Observation, ObservationStatus, Series, Source } from '../types.ts';
import { fetchBytes, fetchText, parseCsv, sleep, toNumber } from '../util.ts';

const SITE = 'https://www.e-stat.go.jp';
const LIST = `${SITE}/stat-search/files?page=1&layout=datalist&data=1&metadata=1&cycle=1&toukei=00350300`
  + '&tstat=000001013141&tclass1=000001013180&tclass2=000001013182&cycle_facet=cycle&tclass3val=0';
const FIRST_YEAR = 2016;
/** これより少ない月は単価が大きく振れるため欠測とする（t または KL） */
const MIN_QUANTITY = 10;

type Unit = 'KG' | 'MT' | 'KL';
const SHOWN: Record<Unit, string> = { KG: '円/kg', MT: '円/t', KL: '円/KL' };
const PARTNERS: [key: string, country: string | null, label: string][] = [
  ['WLD', null, '全世界から'], ['CN', '105', '中国から'], ['KR', '103', '韓国から'], ['ID', '118', 'インドネシアから'],
];

type Item = [key: string, hs6: string, unit: Unit, name: string, category: Category];
export const ITEMS: Item[] = [
  ['resin_abs', '390330', 'KG', 'ABS樹脂', 'material'],
  ['resin_pp', '390210', 'KG', 'ポリプロピレン（PP）', 'material'],
  ['resin_hdpe', '390120', 'KG', '高密度ポリエチレン（HDPE）', 'material'],
  ['resin_ldpe', '390110', 'KG', '低密度ポリエチレン（LDPE）', 'material'],
  ['resin_pvc', '390410', 'KG', '塩化ビニル樹脂（PVC）', 'material'],
  ['resin_pc', '390740', 'KG', 'ポリカーボネート（PC）', 'material'],
  ['resin_pa', '390810', 'KG', 'ポリアミド樹脂（PA6、PA66等）', 'material'],
  ['resin_ps', '390319', 'KG', 'ポリスチレン（PS、発泡性を除く）', 'material'],
  ['rubber_sbr', '400219', 'KG', '合成ゴム（SBR）', 'material'],
  ['rubber_tsnr', '400122', 'MT', '天然ゴム（TSNR）', 'material'],
  ['steel_hot_thin', '720839', 'KG', '熱延鋼板（コイル、厚さ3mm未満）', 'material'],
  ['steel_hot_mid', '720838', 'KG', '熱延鋼板（コイル、厚さ3〜4.75mm未満）', 'material'],
  ['steel_cold', '720917', 'KG', '冷延鋼板（コイル、厚さ0.5〜1mm）', 'material'],
  ['steel_galv', '721049', 'KG', '亜鉛めっき鋼板', 'material'],
  ['stainless_1_3', '721933', 'KG', 'ステンレス冷延鋼板（厚さ1〜3mm）', 'material'],
  ['stainless_05_1', '721934', 'KG', 'ステンレス冷延鋼板（厚さ0.5〜1mm）', 'material'],
  ['aluminum', '760110', 'KG', 'アルミニウム塊', 'material'],
  ['aluminum_alloy', '760120', 'KG', 'アルミニウム合金塊', 'material'],
  ['aluminum_sheet', '760612', 'KG', 'アルミニウム合金板', 'material'],
  ['copper', '740311', 'KG', '電気銅', 'material'],
  ['nickel', '750210', 'KG', 'ニッケル塊', 'material'],
  ['zinc', '790111', 'KG', '亜鉛塊（純度99.99%以上）', 'material'],
  ['pulp_softwood', '470321', 'MT', '漂白針葉樹クラフトパルプ', 'material'],
  ['kraftliner', '480411', 'KG', 'クラフトライナー（未漂白）', 'material'],
  ['lng', '271111', 'MT', 'LNG', 'energy'],
  ['coal_bituminous', '270112', 'MT', '瀝青炭（原料炭を含む）', 'energy'],
  ['crude', '270900', 'KL', '原油', 'energy'],
];

export interface TradeFile {
  id: string; year: number; published: string;
  chapters: [number, number];
  /** 掲載済みの月と、その値の確からしさ */
  months: Map<number, ObservationStatus>;
}

const decode = (s: string) => s.replace(/&amp;/g, '&');

/** 一覧ページから 年 -> 年別ページのURL を読む */
export function parseYears(html: string): Map<number, string> {
  const out = new Map<number, string>();
  for (const [, href] of html.matchAll(/href="([^"]*[?&](?:amp;)?year=\d{4}0[^"]*)"/g)) {
    const url = new URL(decode(href!), SITE);
    out.set(Number(url.searchParams.get('year')!.slice(0, 4)), url.href);
  }
  return out;
}

/** 年別ページから、表題（例: 2026年11月分 品別国別表 (輸入 1-10月：確報、11月：輸入9桁速報) ７部 39-40類）を読む */
export function parseYearPage(html: string): TradeFile[] {
  const files: TradeFile[] = [];
  for (const block of html.split('<article').slice(1)) {
    const id = /file-download\?statInfId=(\d+)&(?:amp;)?fileKind=1/.exec(block)?.[1];
    if (!id) continue;
    const text = block.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').normalize('NFKC').replace(/\s+/g, ' ');
    const title = /(\d{4})年(?:\d+月)?分 品別国別表 \(輸入 ([^)]*)\) \d+部 (\d+)(?:-(\d+))?類/.exec(text);
    const published = /公開\(更新\)日 *(\d{4}-\d{2}-\d{2})/.exec(text)?.[1];
    if (!title || !published) throw new Error(`貿易統計の表題が読めない: ${id}`);
    const months = new Map<number, ObservationStatus>();
    for (const [, from, to, state] of title[2]!.matchAll(/(?:(\d+)-)?(\d+)月:([^、]*)/g)) {
      for (let m = Number(from ?? to); m <= Number(to); m++) months.set(m, state!.includes('速報') ? 'provisional' : 'ok');
    }
    if (!months.size) throw new Error(`貿易統計の対象月が読めない: ${title[0]}`);
    files.push({ id, year: +title[1]!, published, chapters: [+title[3]!, +(title[4] ?? title[3]!)], months });
  }
  return files;
}

const MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** 「品目|相手国キー」ごとの月別単価を求める。数量が少ない月はnull */
export function unitPrices(csv: string, year: number, items: Item[]): Map<string, (number | null)[]> {
  const [head, ...rows] = parseCsv(csv);
  const names = head!.map(h => h.trim().replace(/-Apl$/, '-Apr')); // 2016年のファイルは4月の見出しが誤記
  const col = (name: string) => {
    const i = names.indexOf(name);
    if (i < 0) throw new Error(`貿易統計の列が見つからない: ${name}`);
    return i;
  };
  const cHs = col('HS'), cYear = col('Year'), cCountry = col('Country'), cUnit1 = col('Unit1'), cUnit2 = col('Unit2');
  const cols = MONTH.map(m => ({ q1: col(`Quantity1-${m}`), q2: col(`Quantity2-${m}`), v: col(`Value-${m}`) }));
  const byHs = new Map(items.map(i => [i[1], i]));
  const sums = new Map<string, { q: number; v: number }[]>();
  for (const r of rows) {
    if (r.length < head!.length - 1) continue;
    const item = byHs.get(r[cHs]!.replace(/\D/g, '').slice(0, 6));
    if (!item) continue;
    if (Number(r[cYear]) !== year) throw new Error(`貿易統計の年が一致しない: ${r[cYear]} (${year})`);
    const [key, hs, unit] = item;
    const first = unit === 'KL';
    const actual = r[first ? cUnit1 : cUnit2]!.trim();
    if (actual !== unit) throw new Error(`貿易統計の単位が変わった: HS${hs} ${unit} -> ${actual}`);
    for (const [partner, country] of PARTNERS) {
      if (country && r[cCountry]!.trim() !== country) continue;
      const id = `${key}|${partner}`;
      if (!sums.has(id)) sums.set(id, MONTH.map(() => ({ q: 0, v: 0 })));
      const s = sums.get(id)!;
      cols.forEach((c, m) => {
        s[m]!.q += toNumber(r[first ? c.q1 : c.q2]!);
        s[m]!.v += toNumber(r[c.v]!);
      });
    }
  }
  const out = new Map<string, (number | null)[]>();
  for (const [id, s] of sums) {
    const min = items.find(i => i[0] === id.split('|')[0])![2] === 'KG' ? MIN_QUANTITY * 1000 : MIN_QUANTITY;
    out.set(id, s.map(({ q, v }) => (q >= min && v > 0 ? Math.round(v * 1000 / q * 100) / 100 : null))); // 金額は千円単位
  }
  return out;
}

export const customs: Source = {
  id: 'customs', name: '財務省貿易統計', homeUrl: 'https://www.customs.go.jp/toukei/info/', dataset: '貿易統計 品別国別表（輸入）',
  license: '政府統計の総合窓口（e-Stat）利用規約。商用利用可、出典と加工の明示が必要',
  credit: '出典: 財務省「貿易統計」（e-Stat）を加工して作成', allowLink: true, intervalDays: 7,
  async collect(ctx: CollectContext): Promise<Collected> {
    const pages = parseYears(await fetchText(LIST));
    const latest = Math.max(...pages.keys());
    if (!Number.isFinite(latest)) throw new Error('貿易統計の年別ページが見つからない');
    // 前年の確定値は翌年11月に公開されるため、直近2年は毎回取り直す
    const known = new Set(ctx.knownPeriods('customs.resin_pp.WLD').map(p => Number(p.slice(0, 4))));
    const years = [...pages.keys()].filter(y => y >= FIRST_YEAR && (y >= latest - 1 || !known.has(y))).sort((a, b) => a - b);

    const observations: Observation[] = [];
    for (const year of years) {
      const files = parseYearPage(await fetchText(pages.get(year)!));
      const needed = new Map<TradeFile, Item[]>();
      for (const item of ITEMS) {
        const chapter = Number(item[1].slice(0, 2));
        const file = files.find(f => f.year === year && f.chapters[0] <= chapter && chapter <= f.chapters[1]);
        if (!file) throw new Error(`貿易統計のファイルがない: ${year}年 ${chapter}類`);
        needed.set(file, [...(needed.get(file) ?? []), item]);
      }
      await Promise.all([...needed].map(async ([file, items]) => {
        const csv = new TextDecoder().decode(await fetchBytes(`${SITE}/stat-search/file-download?statInfId=${file.id}&fileKind=1`));
        for (const [id, prices] of unitPrices(csv, year, items)) {
          for (const [m, status] of file.months) {
            const value = prices[m - 1]!;
            observations.push({
              seriesId: `customs.${id.replace('|', '.')}`, start: makeDate(year, m, 1), value,
              status: value === null ? 'missing' : status, publishedAt: file.published,
            });
          }
        }
      }));
      await sleep(500);
    }

    // 取引がほとんどない組み合わせは系列にしない
    const active = new Set(observations.filter(o => o.value !== null).map(o => o.seriesId));
    const absent = ITEMS.filter(i => !active.has(`customs.${i[0]}.WLD`));
    if (absent.length) throw new Error(`貿易統計に品目がない: ${absent.map(i => `HS${i[1]}`).join(', ')}`);
    const series: Series[] = ITEMS.flatMap(([key, hs, unit, name, category]) => PARTNERS.map(([partner, , label]) => ({
      id: `customs.${key}.${partner}`, indicatorId: `jp_import_${key}`, name: `${name} 輸入単価（${label}）`, category, region: 'JP',
      valueType: 'price' as const, unit: SHOWN[unit], currency: 'JPY', basePeriod: null, frequency: 'M' as const,
      definition: `日本の輸入金額÷輸入数量で求めた平均単価（CIF、関税・消費税を含まない）。HS${hs}、${label}。`
        + 'グレード構成の変化でも動くため、特定規格の市場価格ではない。月間数量が少ない月は欠測とする',
      compareGroup: `customs.${key}`, sourceUrl: LIST, sourceCode: `HS${hs}/${partner}`,
    }))).filter(s => active.has(s.id));
    return { series, observations: observations.filter(o => active.has(o.seriesId)), warnings: [] };
  },
};
