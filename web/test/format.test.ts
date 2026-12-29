import assert from 'node:assert/strict';
import { test } from 'node:test';
import { provenance } from '../src/format.ts';

test('出典表示: OECDは規約の引用形式、ほかは情報源の表記。公表日がなければ取得年', () => {
  const s = { sourceId: 'oecd', sourceUrl: 'https://data-explorer.oecd.org/x', dataset: 'Hourly earnings' };
  // 日本時間では2027年1月1日
  const p = provenance(s, { credit: 'c' }, null, '2026-12-31T16:00:00Z');
  assert.equal(p.citation, 'OECD (2027), Hourly earnings, OECD Data Explorer, https://data-explorer.oecd.org/x (accessed on 1 January 2027)');
  assert.equal(p.yearIsFetched, true);
  assert.deepEqual(provenance({ ...s, sourceId: 'nbs' }, { credit: 'c' }, '2025-12-24', '2026-01-05T00:00:00Z'), { year: '2025', yearIsFetched: false, citation: 'c' });
});
