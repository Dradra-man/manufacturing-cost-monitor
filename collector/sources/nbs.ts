import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { addDays, makeDate, periodEnd } from '../period.ts';
import type { Category, Collected, CollectContext, Observation, Series, Source } from '../types.ts';
import { fetchText, sleep, toNumber } from '../util.ts';

const LIST = 'https://www.stats.gov.cn/english/PressRelease/';
const TITLE = 'Market Prices of Important Means of Production in Circulation';

// [ID, 表の品目名（規格を含む）, 名称, カテゴリー]
const ITEMS: [string, string, string, Category][] = [
  ['steel_rebar', 'Rebar (Φ20mm, HRB400E)', '鉄筋 HRB400E', 'material'],
  ['steel_plate', 'Ordinary Medium Plate (20mm, Q235)', '中厚板 Q235', 'material'],
  ['steel_hot', 'Ordinary Hot-Rolled Sheet (4.75-11.5mm, Q235)', '熱延鋼板 Q235', 'material'],
  ['steel_pipe', 'Seamless Steel Pipe (219*6, 20#)', '継目無鋼管 20#', 'material'],
  ['copper', 'Electrolytic Copper (1#)', '電気銅 1#', 'material'],
  ['aluminum', 'Aluminum Ingot (A00)', 'アルミ地金 A00', 'material'],
  ['lead', 'Lead Ingot (1#)', '鉛地金 1#', 'material'],
  ['zinc', 'Zinc Ingot (0#)', '亜鉛地金 0#', 'material'],
  ['resin_pe', 'Polyethylene (LLDPE, Melt Index 2 Film Material)', 'ポリエチレン LLDPEフィルム用', 'material'],
  ['resin_pp', 'Polypropylene (Wire Drawing Material)', 'ポリプロピレン 延伸用', 'material'],
  ['rubber_br', 'Butadiene Rubber (BR9000)', 'ブタジエンゴム BR9000', 'material'],
  ['rubber_natural', 'Natural Rubber (Standard Rubber SCRWF)', '天然ゴム SCRWF', 'material'],
  ['pulp', 'Pulp (Imported Coniferous Pulp)', '輸入針葉樹パルプ', 'material'],
  ['corrugated', 'Corrugated Paper (AA Grade, 120g)', '段ボール中芯原紙 120g', 'material'],
  ['lng', 'Liquefied Natural Gas (LNG)', 'LNG', 'energy'],
  ['lpg', 'Liquefied Petroleum Gas (LPG)', 'LPG', 'energy'],
  ['diesel', 'Diesel Oil (0#, National VI Emission Standard)', '軽油 0#', 'energy'],
  ['coal_thermal', 'Shanxi Superior Mixed Coal (5500 kilocalories)', '一般炭 5500kcal', 'energy'],
  ['coke', 'Coke (Quasi Primary Metallurgical Coke)', 'コークス', 'energy'],
];

// 2026年1月に英語表記だけが変わった品目の旧表記（規格は同じ）
const OLD_LABELS: Record<string, string> = {
  corrugated: 'Corrugated Paper (AA Class 120g)',
  lng: 'Liquefied Natural Gas',
  lpg: 'Liquefied Petroleum Gas',
  coal_thermal: 'Shanxi Superior Mixed Coal (5500 kilocalorie)',
};

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
/** 空白、全角括弧などの表記ゆれを吸収する */
export const normalizeName = (s: string) =>
  s.normalize('NFKC').replace(/φ/g, 'Φ').replace(/\s+/g, '').toLowerCase();

export interface Release { url: string; start: string; published: string }

/** 題名から対象の旬を読む。公表日と整合しない場合はnull */
export function parseRelease(title: string, href: string): Release | null {
  const t = /([A-Za-z]+)\.?\s*(\d{1,2})\s*[-–—]\s*(\d{1,2})\s*,\s*(\d{4})/.exec(title);
  const p = /t(\d{4})(\d{2})(\d{2})_/.exec(href);
  if (!t || !p) return null;
  const month = MONTHS.indexOf(t[1]!.toLowerCase()) + 1;
  if (!month || ![1, 11, 21].includes(+t[2]!)) return null;
  const start = makeDate(+t[4]!, month, +t[2]!);
  const end = periodEnd(start, 'T');
  const published = `${p[1]}-${p[2]}-${p[3]}`;
  if (published < end || published > addDays(end, 25)) return null;
  return { url: new URL(href, LIST).href, start, published };
}

export function parseList(html: string): { releases: Release[]; unreadable: string[] } {
  const releases: Release[] = [], unreadable: string[] = [];
  for (const tag of html.match(/<a\s[^>]*>/gi) ?? []) {
    const title = /title="([^"]*)"/i.exec(tag)?.[1], href = /href="([^"]*)"/i.exec(tag)?.[1];
    if (!href || !title?.startsWith(TITLE)) continue;
    const r = parseRelease(title, href);
    if (r) releases.push(r); else unreadable.push(`${title} ${href}`);
  }
  return { releases, unreadable };
}

/** 本文の表から 正規化した品目名 -> [単位, 価格] を読む */
export function parseTable(html: string): Map<string, [string, string]> {
  const out = new Map<string, [string, string]>();
  for (const tr of html.match(/<tr[\s\S]*?<\/tr>/gi) ?? []) {
    const c = (tr.match(/<t[dh][\s\S]*?<\/t[dh]>/gi) ?? []).map(text);
    if (c.length === 5 && c[1] && c[2]) out.set(normalizeName(c[0]!), [c[1], c[2]]);
  }
  return out;
}

export function findItem(table: Map<string, [string, string]>, key: string, label: string) {
  const old = OLD_LABELS[key];
  return table.get(normalizeName(label)) ?? (old ? table.get(normalizeName(old)) : undefined);
}

export const nbs: Source = {
  id: 'nbs', name: '中国国家統計局', homeUrl: 'https://www.stats.gov.cn/english/', dataset: 'Market Prices of Important Means of Production in Circulation',
  license: '統計データの利用可。引用時は所定の出典表示が必要',
  credit: 'Quoted from the website of the National Bureau of Statistics (www.stats.gov.cn)',
  allowLink: true, intervalDays: 1,
  async collect(ctx: CollectContext): Promise<Collected> {
    const known = new Set(ctx.knownPeriods('nbs.steel_hot'));
    const warnings: string[] = [];
    const first = await fetchText(LIST);
    const total = Number(/countPage\s*=\s*(\d+)/.exec(first)?.[1]);
    if (!total) throw new Error('公表一覧のページ数が読めない');
    // 初回だけ全ページを遡る。以後は先頭2ページ（約1か月分）を確認する
    const lists = [first];
    for (let i = 1; i < (known.size ? Math.min(2, total) : total); i++) {
      await sleep(1000);
      lists.push(await fetchText(`${LIST}index_${i}.html`));
    }
    const releases = new Map<string, Release>();
    for (const html of lists) {
      const { releases: found, unreadable } = parseList(html);
      for (const r of found) if (!releases.has(r.start)) releases.set(r.start, r);
      warnings.push(...unreadable.map(u => `対象期間を読めない公表: ${u}`));
    }
    if (!releases.size) throw new Error('価格の公表が一覧に見つからない');

    const series: Series[] = ITEMS.map(([key, label, name, category]) => ({
      id: `nbs.${key}`, indicatorId: `cn_${key}`, name, category, region: 'CN', valueType: 'price', unit: '元/t', currency: 'CNY',
      basePeriod: null, frequency: 'T', definition: `中国の流通段階における旬平均の市場価格。規格: ${label}`,
      compareGroup: null, sourceUrl: LIST, sourceCode: label,
    }));
    const observations: Observation[] = [];
    mkdirSync(ctx.cacheDir, { recursive: true });
    for (const r of [...releases.values()].sort((a, b) => a.start.localeCompare(b.start))) {
      if (known.has(r.start)) continue;
      // 公表済みページは変わらないため保存して再利用する
      const file = join(ctx.cacheDir, `${r.url.split('/').at(-1)}`);
      let html: string;
      if (existsSync(file)) html = readFileSync(file, 'utf8');
      else { await sleep(1000); html = await fetchText(r.url); }
      const table = parseTable(html);
      const absent: string[] = [];
      for (const [key, label] of ITEMS) {
        const hit = findItem(table, key, label);
        if (!hit) { absent.push(label); continue; }
        if (hit[0].toLowerCase() !== 'ton') throw new Error(`単位が変わった: ${label} ${hit[0]}`);
        observations.push({ seriesId: `nbs.${key}`, start: r.start, value: toNumber(hit[1]), status: 'ok', publishedAt: r.published });
      }
      if (absent.length === ITEMS.length) throw new Error(`価格表が読めない: ${r.url}`);
      if (absent.length) warnings.push(`${r.start} に品目がない: ${absent.join(' / ')}`);
      writeFileSync(file, html);
    }
    // 新しい公表がない日は、最新の既知データを確認できたことだけを記録する
    if (!observations.length) {
      const latest = [...releases.values()].sort((a, b) => b.start.localeCompare(a.start))[0]!;
      const table = parseTable(await fetchText(latest.url));
      for (const [key, label] of ITEMS) {
        const hit = findItem(table, key, label);
        if (hit) observations.push({ seriesId: `nbs.${key}`, start: latest.start, value: toNumber(hit[1]), status: 'ok', publishedAt: latest.published });
      }
    }
    return { series, observations, warnings };
  },
};
