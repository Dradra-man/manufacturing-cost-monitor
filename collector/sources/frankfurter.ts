import { addDays } from '../period.ts';
import type { Collected, CollectContext, Observation, Series, Source } from '../types.ts';
import { fetchJson } from '../util.ts';

const API = 'https://api.frankfurter.dev/v2/rates';
const FIRST_DAY = '2015-01-01';
// [通貨, 地域, 名称, 対円レートの表示単位（1または100通貨単位）]
const CURRENCIES: [string, string, string, number][] = [
  ['CNY', 'CN', '人民元', 1], ['KRW', 'KR', '韓国ウォン', 100], ['IDR', 'ID', 'インドネシアルピア', 100],
  ['EUR', 'EU', 'ユーロ', 1], ['GBP', 'GB', '英ポンド', 1], ['CHF', 'CH', 'スイスフラン', 1],
  ['TWD', 'TW', '台湾ドル', 1], ['THB', 'TH', 'タイバーツ', 1], ['VND', 'VN', 'ベトナムドン', 100],
  ['INR', 'IN', 'インドルピー', 1], ['MYR', 'MY', 'マレーシアリンギット', 1], ['PHP', 'PH', 'フィリピンペソ', 1],
  ['SGD', 'SG', 'シンガポールドル', 1], ['AUD', 'AU', '豪ドル', 1], ['CAD', 'CA', 'カナダドル', 1],
  ['MXN', 'MX', 'メキシコペソ', 1], ['BRL', 'BR', 'ブラジルレアル', 1], ['TRY', 'TR', 'トルコリラ', 1],
  ['PLN', 'PL', 'ポーランドズロチ', 1], ['CZK', 'CZ', 'チェココルナ', 1], ['HUF', 'HU', 'ハンガリーフォリント', 1],
];
const isWeekday = (d: string) => ![0, 6].includes(new Date(`${d}T00:00:00Z`).getUTCDay());

export const frankfurter: Source = {
  id: 'frankfurter', name: 'Frankfurter', homeUrl: 'https://frankfurter.dev/', dataset: 'Blended reference rates',
  license: '合成レートは商用を含め利用可', credit: '出典: Frankfurter（各国中央銀行等の公表値に基づく合成レート）', allowLink: true, intervalDays: 1,
  async collect(ctx: CollectContext): Promise<Collected> {
    const last = ctx.knownPeriods('frankfurter.USDJPY').at(-1);
    const from = last ? addDays(last, -14) : FIRST_DAY; // 直近は後から変わり得るため2週間分を取り直す
    const quotes = ['JPY', ...CURRENCIES.map(c => c[0])];
    const rows: { date: string; quote: string; rate: number }[] = await fetchJson(`${API}?from=${from}&base=USD&quotes=${quotes.join(',')}`);
    const days = new Map<string, Record<string, number>>();
    for (const r of rows) {
      if (typeof r.rate !== 'number' || !(r.rate > 0)) throw new Error(`レートが不正: ${JSON.stringify(r)}`);
      if (isWeekday(r.date)) (days.get(r.date) ?? days.set(r.date, {}).get(r.date)!)[r.quote] = r.rate;
    }
    const absent = quotes.filter(q => !rows.some(r => r.quote === q));
    if (absent.length) throw new Error(`通貨が取得できない: ${absent.join(', ')}`);

    const common = { category: 'fx', valueType: 'rate', currency: null, basePeriod: null, frequency: 'D', compareGroup: null, sourceUrl: 'https://frankfurter.dev/' } as const;
    const note = '各国中央銀行等の公表値を合成した参考レート（平日のみ）。実際の取引レートとは異なる';
    const series: Series[] = [{
      ...common, id: 'frankfurter.USDJPY', indicatorId: 'fx_USDJPY', name: '米ドル/円', region: 'US', unit: '円/USD', definition: note, sourceCode: 'USD/JPY',
    }];
    for (const [code, region, name, per] of CURRENCIES) {
      series.push({
        ...common, id: `frankfurter.${code}JPY`, indicatorId: `fx_${code}JPY`, name: `${name}/円`, region,
        unit: `円/${per === 1 ? '' : per}${code}`, definition: `${note}。対米ドルレートから算出`, sourceCode: `USD/JPY ÷ USD/${code}`,
      }, {
        ...common, id: `frankfurter.USD${code}`, indicatorId: `fx_USD${code}`, name: `米ドル/${name}`, region,
        unit: `${code}/USD`, definition: note, sourceCode: `USD/${code}`,
      });
    }
    const observations: Observation[] = [];
    const push = (seriesId: string, start: string, value: number) => observations.push({ seriesId, start, value, status: 'ok', publishedAt: null });
    for (const [date, r] of days) {
      if (r.JPY) push('frankfurter.USDJPY', date, r.JPY);
      for (const [code, , , per] of CURRENCIES) {
        const x = r[code];
        if (!x) continue;
        push(`frankfurter.USD${code}`, date, x);
        if (r.JPY) push(`frankfurter.${code}JPY`, date, Number((r.JPY / x * per).toPrecision(5)));
      }
    }
    return { series, observations, warnings: [] };
  },
};
