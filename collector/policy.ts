// 公開してはいけないデータと、価格として扱えない値の決まり。登録、保存前の検査、移行で同じ条件を使う
import type { DatabaseSync } from 'node:sqlite';

/**
 * 再配布の権利を確認できず、収集も公開もしない指標。
 * oecd_minimum_wage: OECDのメタデータに、非商用に限定された WageIndicator Foundation のデータを含むとあり、
 * どの国が該当するかも示されていない（docs/oecd_compliance.md）
 */
export const EXCLUDED_INDICATORS = ['oecd_minimum_wage'];

const EXCLUDED = `SELECT series_id FROM series WHERE indicator_id IN (${EXCLUDED_INDICATORS.map(i => `'${i}'`).join(',')})`;
/** Eurostatは、価格がない期間を0で返すことがある */
const NOT_A_PRICE = "value <= 0 AND series_id IN (SELECT series_id FROM series WHERE source_id='eurostat' AND value_type='price')";

/** 決まりに従った場合に残るはずの件数 */
export const countAllowed = (db: DatabaseSync) =>
  db.prepare(`SELECT count(*) rows, count(CASE WHEN NOT coalesce(${NOT_A_PRICE}, 0) THEN value END) valued
    FROM observations WHERE series_id NOT IN (${EXCLUDED})`).get() as { rows: number; valued: number };

/** 蓄積済みのデータに決まりを適用する。何度実行しても結果は同じ */
export function applyPolicy(db: DatabaseSync): { removed: number; corrected: number } {
  db.exec('BEGIN');
  let removed: number, corrected: number;
  try {
    removed = Number(db.prepare(`DELETE FROM observations WHERE series_id IN (${EXCLUDED})`).run().changes);
    db.exec(`DELETE FROM series WHERE series_id IN (${EXCLUDED})`);
    corrected = Number(db.prepare(`UPDATE observations SET value=NULL, status='missing' WHERE ${NOT_A_PRICE}`).run().changes);
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
  // 削除した値をファイルの空き領域にも残さない
  if (removed) db.exec('VACUUM');
  return { removed, corrected };
}
