import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Store } from '../db.ts';
import type { Collected, Observation, Source } from '../types.ts';

const source: Source = {
  id: 't', name: 't', homeUrl: '', dataset: 'd', license: '', credit: '', allowLink: true, intervalDays: 1,
  collect: async () => { throw new Error('未使用'); },
};
const data = (...obs: [string, number | null][]): Collected => ({
  series: [{
    id: 't.a', indicatorId: 'a', name: 'a', category: 'material', region: 'JP', valueType: 'price', unit: '円/kg', currency: 'JPY',
    basePeriod: null, frequency: 'M', definition: '', compareGroup: null, sourceUrl: '', sourceCode: '',
  }],
  observations: obs.map(([start, value]): Observation => ({ seriesId: 't.a', start, value, status: value === null ? 'missing' : 'ok', publishedAt: null })),
  warnings: [],
});
const open = () => { const s = new Store(':memory:'); s.registerSource(source); return s; };
const rows = (s: Store) => s.db.prepare('SELECT period_start p, value v, status s FROM observations ORDER BY 1').all().map(r => [r.p, r.v, r.s]);

test('再取得しても重複せず、改定値で上書きする', () => {
  const s = open();
  s.save(source, data(['2026-01-01', 1], ['2026-02-01', 2]), 'x');
  s.save(source, data(['2026-01-01', 1], ['2026-02-01', 2.5]), 'y');
  assert.deepEqual(rows(s), [['2026-01-01', 1, 'ok'], ['2026-02-01', 2.5, 'ok']]);
});

test('欠測で既存の値を消さない。抜けた期間は欠測にし、後から埋まる', () => {
  const s = open();
  s.save(source, data(['2026-01-01', 1], ['2026-03-01', 3]), 'x');
  assert.deepEqual(rows(s)[1], ['2026-02-01', null, 'missing']);
  s.save(source, data(['2026-01-01', null], ['2026-02-01', 2]), 'y');
  assert.deepEqual(rows(s), [['2026-01-01', 1, 'ok'], ['2026-02-01', 2, 'ok'], ['2026-03-01', 3, 'ok']]);
});

test('登録の途中で失敗したら全て取り消し、前回のデータを残す', () => {
  const s = open();
  s.save(source, data(['2026-01-01', 1]), 'x');
  const broken = data(['2026-01-01', 9]);
  broken.observations.push({ seriesId: 't.unknown', start: '2026-01-01', value: 1, status: 'ok', publishedAt: null });
  assert.throws(() => s.save(source, broken, 'y'), /系列の定義がない/);
  assert.throws(() => s.save(source, data(), 'y'), /0件/);
  assert.deepEqual(rows(s), [['2026-01-01', 1, 'ok']]);
});

test('エラーは取得記録に残り、最終成功日時は変わらない', () => {
  const s = open();
  s.logRun('t', '2026-01-01T00:00:00Z', 1, [], null);
  const before = s.lastSuccess('t');
  s.logRun('t', '2026-01-02T00:00:00Z', 0, [], 'HTTP 500');
  assert.ok(before);
  assert.equal(s.lastSuccess('t'), before);
  assert.equal(s.db.prepare("SELECT error_message e FROM fetch_runs WHERE status='error'").get()!.e, 'HTTP 500');
});

test('以前のデータベースに列を追加し、取得しなかった系列にもデータセット名を付ける', () => {
  const s = open();
  s.save(source, data(['2026-01-01', 1]), 'x');
  s.db.exec("INSERT INTO series SELECT 't.old',indicator_id,name_ja,category,region,value_type,unit,currency,base_period,frequency,definition_ja,compare_group,source_id,source_url,source_code,NULL FROM series; UPDATE series SET dataset_name=NULL");
  assert.equal(s.lacksDataset('t'), true);
  s.save(source, data(['2026-01-01', 1]), 'y');
  assert.equal(s.lacksDataset('t'), false);
  assert.deepEqual(s.db.prepare('SELECT DISTINCT dataset_name d FROM series').all().map(r => r.d), ['d']);
});
