import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Store } from '../db.ts';
import { applyPolicy, countAllowed } from '../policy.ts';

test('公開条件: 除外指標を削除し、Eurostatの価格0を欠測にする。ほかの0は残す', () => {
  const { db } = new Store(':memory:');
  db.exec("INSERT INTO sources VALUES ('eurostat','','','','',1),('oecd','','','','',1)");
  const add = (id: string, indicator: string, type: string, source: string, ...values: number[]) => {
    db.prepare("INSERT INTO series VALUES (?,?,'','labor','DE',?,'',NULL,NULL,'M','',NULL,?,'','',NULL)").run(id, indicator, type, source);
    values.forEach((v, i) => db.prepare("INSERT INTO observations VALUES (?,?,'',?,'ok',NULL,'x')").run(id, `2026-0${i + 1}-01`, v));
  };
  add('price', 'p', 'price', 'eurostat', 0, 5);
  add('index', 'i', 'index', 'eurostat', 0);
  add('wage', 'oecd_wage_index', 'index', 'oecd', 100);
  add('mw', 'oecd_minimum_wage', 'price', 'oecd', 10, 11);
  const expected = countAllowed(db);
  assert.deepEqual(applyPolicy(db), { removed: 2, corrected: 1 });
  const now = db.prepare('SELECT count(*) rows, count(value) valued FROM observations').get()!;
  assert.deepEqual([now.rows, now.valued], [expected.rows, expected.valued]);
  assert.deepEqual([now.rows, now.valued], [4, 3]);
  assert.equal(db.prepare("SELECT status FROM observations WHERE series_id='price' AND period_start='2026-01-01'").get()!.status, 'missing');
  assert.equal(db.prepare("SELECT count(*) n FROM series WHERE series_id='mw'").get()!.n, 0);
  assert.deepEqual(applyPolicy(db), { removed: 0, corrected: 0 });
});
