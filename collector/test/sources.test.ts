import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ITEMS, parseYearPage, parseYears, unitPrices } from '../sources/customs.ts';
import { region } from '../sources/eurostat.ts';
import { findItem, parseRelease, parseTable } from '../sources/nbs.ts';
import { parseCsv, toNumber } from '../util.ts';

test('CSVの引用符と改行、数値の検証', () => {
  assert.deepEqual(parseCsv('\uFEFFa,"b,""c"""\r\n1,"2\n3"'), [['a', 'b,"c"'], ['1', '2\n3']]);
  assert.equal(toNumber('1,234.5'), 1234.5);
  assert.throws(() => toNumber(''));
  assert.throws(() => toNumber('n/a'));
});

test('中国: 題名から旬を読み、公表日と矛盾するものは採用しない', () => {
  const title = 'Market Prices of Important Means of Production in Circulation, December 11-20, 2026';
  assert.deepEqual(parseRelease(title, './202612/t20261223_1.html'),
    { url: 'https://www.stats.gov.cn/english/PressRelease/202612/t20261223_1.html', start: '2026-12-11', published: '2026-12-23' });
  assert.equal(parseRelease(title, './202512/t20251223_1.html'), null);
});

test('中国: 2025年以前の旧表記も同じ品目として読む', () => {
  const row = (name: string) => parseTable(`<table><tr><td>${name}</td><td>ton</td><td>3614.8</td><td>1</td><td>2</td></tr></table>`);
  assert.deepEqual(findItem(row('Liquefied Natural Gas'), 'lng', 'Liquefied Natural Gas (LNG)'), ['ton', '3614.8']);
  assert.deepEqual(findItem(row('Liquefied Natural Gas（LNG）'), 'lng', 'Liquefied Natural Gas (LNG)'), ['ton', '3614.8']);
  assert.equal(findItem(row('Shanxi Mixed Coal (5000 kilocalorie)'), 'coal_thermal', 'Shanxi Superior Mixed Coal (5500 kilocalories)'), undefined);
});

test('Eurostat: 商用で再利用できない国を除く', () => {
  assert.deepEqual(['EU27_2020', 'EL', 'DE', 'TR', 'UK', 'US', 'XK', 'EA20', 'EU28'].map(region), ['EU', 'GR', 'DE', 'TR', null, null, null, null, null]);
});

test('貿易統計: 一覧と表題を読む', () => {
  const years = parseYears('<a href="/stat-search/files?page=1&amp;toukei=00350300&amp;year=20260&amp;month=24101211">');
  assert.equal(years.get(2026), 'https://www.e-stat.go.jp/stat-search/files?page=1&toukei=00350300&year=20260&month=24101211');
  const article = (title: string) => `<article><a>${title}</a><span>公開（更新）日&nbsp;&nbsp;</span>2026-12-25<a href="/stat-search/file-download?statInfId=0001&fileKind=1">`;
  const [f] = parseYearPage(article('2026年11月分 品別国別表 (輸入 1-10月：確報、11月：輸入9桁速報) ７部 39-40類'));
  assert.deepEqual([f!.id, f!.year, f!.published, f!.chapters], ['0001', 2026, '2026-12-25', [39, 40]]);
  assert.deepEqual([f!.months.size, f!.months.get(10), f!.months.get(11), f!.months.get(12)], [11, 'ok', 'provisional', undefined]);
  const [g] = parseYearPage(article('2022年分 品別国別表 (輸入 1-12月：確定) ３部 15類'));
  assert.deepEqual([g!.year, g!.chapters, g!.months.size], [2022, [15, 15], 12]);
  assert.throws(() => parseYearPage(article('別の表')), /表題が読めない/);
});

test('貿易統計: 単価の計算、少量の除外、単位の変化', () => {
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const head = ['Exp or Imp', 'Year', 'HS', 'Country', 'Unit1', 'Unit2', ...months.flatMap(m => [`Quantity1-${m}`, `Quantity2-${m}`, `Value-${m}`])];
  const row = (hs: string, country: string, unit: string, jan: number[], feb: number[]) =>
    ['2', '2026', `'${hs}`, country, '', unit, ...jan, ...feb, ...Array(30).fill(0)].join(',');
  const abs = ITEMS.filter(i => i[0] === 'resin_abs');
  const csv = [head.join(','),
    row('390330010', '103', 'KG', [0, 20000, 6000], [0, 9999, 9999]),
    row('390330090', '105', 'KG', [0, 20000, 10000], [0, 1, 1])].join('\n');
  const p = unitPrices(csv, 2026, abs);
  assert.equal(p.get('resin_abs|KR')![0], 300);
  assert.equal(p.get('resin_abs|WLD')![0], 400); // 金額の合計 ÷ 数量の合計
  assert.equal(p.get('resin_abs|KR')![1], null); // 10t未満
  assert.equal(p.get('resin_abs|WLD')![1], 1000);
  assert.equal(p.has('resin_abs|ID'), false);
  assert.throws(() => unitPrices(csv.replaceAll(',KG,', ',MT,'), 2026, abs), /単位が変わった/);
  assert.equal(unitPrices(csv.replaceAll('-Apr', '-Apl'), 2026, abs).get('resin_abs|KR')![0], 300);
  assert.throws(() => unitPrices(csv.replace('Value-Mar', 'X'), 2026, abs), /列が見つからない/);
});
