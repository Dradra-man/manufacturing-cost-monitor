// 保存前の検査。壊れている、または更新前より観測値が減っている場合は保存させない
// 使い方: node collector/check-db.ts <更新前のDB> <更新後のDB>
import { existsSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

export function inspect(path: string) {
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    const state = db.prepare('PRAGMA quick_check').get()!.quick_check;
    if (state !== 'ok') throw new Error(`データベースが壊れている: ${state}`);
    return db.prepare('SELECT count(*) rows, count(value) valued FROM observations').get() as { rows: number; valued: number };
  } finally { db.close(); }
}

export function verify(before: string, after: string): string {
  const now = inspect(after);
  if (!now.valued) throw new Error('観測値が1件もない');
  if (!existsSync(before)) return `初回: ${now.valued}件`;
  const old = inspect(before);
  if (now.rows < old.rows || now.valued < old.valued) throw new Error(`観測値が減っている: ${old.valued}件 -> ${now.valued}件`);
  return `検査合格: ${old.valued}件 -> ${now.valued}件`;
}

if (import.meta.main) console.log(verify(process.argv[2]!, process.argv[3]!));
