import type { Category, SeriesInfo } from './types.ts';

/** 指標一覧に最初から表示する主要指標。重点4か国と国際市況を中心に選ぶ */
const IDS = [
  'worldbank.iron_ore', 'worldbank.aluminum', 'worldbank.copper', 'worldbank.zinc', 'worldbank.nickel', 'worldbank.tin', 'worldbank.rubber_tsr20',
  'customs.steel_hot_thin.WLD', 'customs.steel_cold.WLD', 'customs.stainless_1_3.WLD', 'customs.resin_abs.WLD', 'customs.resin_pp.WLD',
  'customs.resin_hdpe.WLD', 'customs.resin_pvc.WLD', 'customs.resin_pa.WLD', 'customs.resin_pc.WLD', 'customs.pulp_softwood.WLD',
  'nbs.steel_hot', 'nbs.copper', 'nbs.aluminum', 'nbs.resin_pp', 'nbs.resin_pe', 'nbs.corrugated',
  'oecd.wage_index.JP', 'oecd.wage_index.KR', 'ilo.wage_mfg_local.CN', 'ilo.wage_mfg_local.ID', 'bls.wage', 'eurostat.labor_cost.EU',
  'mhlw.minimum_wage', 'ilo.minimum_wage_local.KR', 'ilo.minimum_wage_local.CN', 'ilo.minimum_wage_local.ID',
  'worldbank.brent', 'worldbank.wti', 'worldbank.gas_us', 'worldbank.gas_eu', 'worldbank.lng_jp', 'worldbank.coal_au', 'jepx.system',
  'nbs.lng', 'nbs.coal_thermal', 'nbs.diesel', 'eurostat.power_industry.EU', 'eurostat.gas_industry.EU',
  'frankfurter.USDJPY', 'frankfurter.CNYJPY', 'frankfurter.KRWJPY', 'frankfurter.IDRJPY', 'frankfurter.EURJPY', 'frankfurter.THBJPY',
  'frankfurter.VNDJPY', 'frankfurter.USDCNY', 'frankfurter.USDKRW', 'frankfurter.USDIDR',
  'bls.ocean', 'bls.truck', 'eurostat.land_transport.EU', 'eurostat.water_transport.EU', 'eurostat.air_transport.EU',
];
const rank = new Map(IDS.map((id, i) => [id, i]));
export const isFeatured = (id: string) => rank.has(id);
export const byFeatured = (a: SeriesInfo, b: SeriesInfo) => rank.get(a.id)! - rank.get(b.id)!;

/** ホーム画面のカテゴリー別代表指標（初期設定）。利用者が画面で変更できる */
export const REPRESENTATIVES: Record<Category, string[]> = {
  material: ['customs.steel_hot_thin.WLD', 'worldbank.copper', 'worldbank.aluminum', 'customs.resin_pp.WLD'],
  labor: ['oecd.wage_index.JP', 'ilo.minimum_wage_local.CN', 'oecd.wage_index.KR', 'ilo.wage_mfg_local.ID'],
  energy: ['worldbank.brent', 'worldbank.lng_jp', 'worldbank.coal_au', 'jepx.system'],
  fx: ['frankfurter.USDJPY', 'frankfurter.CNYJPY', 'frankfurter.KRWJPY', 'frankfurter.IDRJPY'],
  logistics: ['bls.ocean', 'bls.truck', 'eurostat.land_transport.EU', 'eurostat.air_transport.EU'],
};

/** ホーム画面の推移グラフ。各組は情報源の条件（通貨、頻度）がそろう指標だけで構成する */
export const TREND_SETS: { key: string; label: string; note: string; items: [id: string, label: string][] }[] = [
  {
    key: 'jp', label: '日本の輸入単価（円建て）', note: '財務省貿易統計・月次。輸入金額÷数量の平均単価で、為替の変動も含む',
    items: [['customs.steel_hot_thin.WLD', '鉄鋼（熱延鋼板 3mm未満）'], ['customs.copper.WLD', '銅（電気銅）'], ['customs.aluminum.WLD', 'アルミニウム塊'], ['customs.crude.WLD', '原油']],
  },
  {
    key: 'world', label: '国際市況（米ドル建て）', note: '世界銀行・月次。鉄鋼の国際価格は収録がないため鉄鉱石を表示',
    items: [['worldbank.iron_ore', '鉄鉱石'], ['worldbank.copper', '銅'], ['worldbank.aluminum', 'アルミニウム'], ['worldbank.brent', '原油 Brent']],
  },
];
