import type { SeriesInfo } from './types.ts';

/** トップ画面に最初から表示する主要指標。重点4か国と国際市況を中心に選ぶ */
const IDS = [
  'worldbank.iron_ore', 'worldbank.aluminum', 'worldbank.copper', 'worldbank.zinc', 'worldbank.nickel', 'worldbank.tin', 'worldbank.rubber_tsr20',
  'customs.steel_hot_thin.WLD', 'customs.steel_cold.WLD', 'customs.stainless_1_3.WLD', 'customs.resin_abs.WLD', 'customs.resin_pp.WLD',
  'customs.resin_hdpe.WLD', 'customs.resin_pvc.WLD', 'customs.resin_pa.WLD', 'customs.resin_pc.WLD', 'customs.pulp_softwood.WLD',
  'nbs.steel_hot', 'nbs.copper', 'nbs.aluminum', 'nbs.resin_pp', 'nbs.resin_pe', 'nbs.corrugated',
  'oecd.wage_index.JP', 'oecd.wage_index.KR', 'ilo.wage_mfg_local.CN', 'ilo.wage_mfg_local.ID', 'bls.wage', 'eurostat.labor_cost.EU',
  'mhlw.minimum_wage', 'oecd.minimum_wage.KR', 'ilo.minimum_wage_local.CN', 'ilo.minimum_wage_local.ID',
  'worldbank.brent', 'worldbank.wti', 'worldbank.gas_us', 'worldbank.gas_eu', 'worldbank.lng_jp', 'worldbank.coal_au', 'jepx.system',
  'nbs.lng', 'nbs.coal_thermal', 'nbs.diesel', 'eurostat.power_industry.EU', 'eurostat.gas_industry.EU',
  'frankfurter.USDJPY', 'frankfurter.CNYJPY', 'frankfurter.KRWJPY', 'frankfurter.IDRJPY', 'frankfurter.EURJPY', 'frankfurter.THBJPY',
  'frankfurter.VNDJPY', 'frankfurter.USDCNY', 'frankfurter.USDKRW', 'frankfurter.USDIDR',
  'bls.ocean', 'bls.truck', 'eurostat.land_transport.EU', 'eurostat.water_transport.EU', 'eurostat.air_transport.EU',
];
const rank = new Map(IDS.map((id, i) => [id, i]));
export const isFeatured = (id: string) => rank.has(id);
export const byFeatured = (a: SeriesInfo, b: SeriesInfo) => rank.get(a.id)! - rank.get(b.id)!;
