import * as XLSX from 'xlsx';
import { parsePeriod } from '../period.ts';
import type { Category, Collected, Observation, Series, Source } from '../types.ts';
import { fetchBytes, fetchText } from '../util.ts';

const PAGE = 'https://www.worldbank.org/en/research/commodity-markets';

// [ID, Excelの列見出し, 列の単位, 名称, カテゴリー, 地域, 表示単位, 比較グループ]
const ITEMS: [string, string, string, string, Category, string, string, string?][] = [
  ['brent', 'Crude oil, Brent', '($/bbl)', '原油 Brent', 'energy', 'WLD', 'USD/bbl', 'crude'],
  ['wti', 'Crude oil, WTI', '($/bbl)', '原油 WTI', 'energy', 'WLD', 'USD/bbl', 'crude'],
  ['dubai', 'Crude oil, Dubai', '($/bbl)', '原油 Dubai', 'energy', 'WLD', 'USD/bbl', 'crude'],
  ['gas_us', 'Natural gas, US', '($/mmbtu)', '天然ガス 米国', 'energy', 'US', 'USD/mmbtu', 'gas'],
  ['gas_eu', 'Natural gas, Europe', '($/mmbtu)', '天然ガス 欧州', 'energy', 'EU', 'USD/mmbtu', 'gas'],
  ['lng_jp', 'Liquefied natural gas, Japan', '($/mmbtu)', 'LNG 日本', 'energy', 'JP', 'USD/mmbtu', 'gas'],
  ['coal_au', 'Coal, Australian', '($/mt)', '石炭 豪州', 'energy', 'WLD', 'USD/t', 'coal'],
  ['iron_ore', 'Iron ore, cfr spot', '($/dmtu)', '鉄鉱石', 'material', 'WLD', 'USD/dmtu'],
  ['aluminum', 'Aluminum', '($/mt)', 'アルミニウム', 'material', 'WLD', 'USD/t'],
  ['copper', 'Copper', '($/mt)', '銅', 'material', 'WLD', 'USD/t'],
  ['zinc', 'Zinc', '($/mt)', '亜鉛', 'material', 'WLD', 'USD/t'],
  ['nickel', 'Nickel', '($/mt)', 'ニッケル', 'material', 'WLD', 'USD/t'],
  ['tin', 'Tin', '($/mt)', 'すず', 'material', 'WLD', 'USD/t'],
  ['lead', 'Lead', '($/mt)', '鉛', 'material', 'WLD', 'USD/t'],
  ['rubber_tsr20', 'Rubber, TSR20', '($/kg)', '天然ゴム TSR20', 'material', 'WLD', 'USD/kg', 'rubber'],
  ['rubber_rss3', 'Rubber, RSS3', '($/kg)', '天然ゴム RSS3', 'material', 'WLD', 'USD/kg', 'rubber'],
];

export const worldbank: Source = {
  id: 'worldbank', name: '世界銀行', homeUrl: PAGE, dataset: 'Commodity Price Data (The Pink Sheet)',
  license: 'CC BY 4.0', credit: '出典: The World Bank, Commodity Price Data (The Pink Sheet)',
  allowLink: true, intervalDays: 7,
  async collect(): Promise<Collected> {
    const link = /https:\/\/thedocs\.worldbank\.org\/[^"\s]*CMO-Historical-Data-Monthly\.xlsx/.exec(await fetchText(PAGE));
    if (!link) throw new Error('月次Excelへのリンクが見つからない');
    const sheet = XLSX.read(await fetchBytes(link[0])).Sheets['Monthly Prices'];
    if (!sheet) throw new Error('シート Monthly Prices が見つからない');
    const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: true });
    const clean = (v: unknown) => String(v ?? '').replace(/\*/g, '').trim();

    const head = rows.findIndex(r => r.some(c => clean(c) === 'Crude oil, Brent'));
    if (head < 0) throw new Error('見出し行が見つからない');
    const names = Array.from(rows[head]!, clean), units = Array.from(rows[head + 1]!, clean);
    const updated = rows.slice(0, head).flat().map(clean).map(t => /^Updated on (.+)$/.exec(t)?.[1]).find(Boolean);
    const publishedAt = updated ? new Date(`${updated} UTC`).toISOString().slice(0, 10) : null;
    const body = rows.filter(r => /^\d{4}M\d{2}$/.test(String(r[0])));

    const series: Series[] = [], observations: Observation[] = [];
    for (const [key, header, unit, name, category, region, shown, group] of ITEMS) {
      const col = names.indexOf(header);
      if (col < 0 || units[col] !== unit) throw new Error(`列または単位が変わった: ${header} ${unit} -> ${units[col]}`);
      const id = `worldbank.${key}`;
      series.push({
        id, indicatorId: key, name, category, region, valueType: 'price', unit: shown, currency: 'USD', basePeriod: null,
        frequency: 'M', definition: `世界銀行 Pink Sheet の月平均価格（名目USD）。原表記: ${header}`,
        compareGroup: group ? `worldbank.${group}` : null, sourceUrl: PAGE, sourceCode: header,
      });
      for (const r of body) {
        const v = r[col];
        if (typeof v === 'number') {
          const start = parsePeriod(String(r[0]));
          // 更新日は最新月の公表日。過去月の公表日は分からない
          observations.push({ seriesId: id, start, value: v, status: 'ok', publishedAt: r === body.at(-1) ? publishedAt : null });
        }
      }
    }
    return { series, observations, warnings: [] };
  },
};
