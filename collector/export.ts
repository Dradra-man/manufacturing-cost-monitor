// 画面用のJSONを書き出す。使い方: node collector/export.ts [--db=data/mci.sqlite] [--out=web/public/data]
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { parseArgs } from 'node:util';
import { isStale, previousChange, recentMoves, yearChange } from '../web/src/calc.ts';
import type { Catalog, Frequency, MovesFile, Point, SeriesFile, SeriesInfo, SourceInfo } from '../web/src/types.ts';

const { values: opt } = parseArgs({
  options: { db: { type: 'string', default: 'data/mci.sqlite' }, out: { type: 'string', default: 'web/public/data' } },
});
if (!existsSync(opt.db)) throw new Error(`データベースがない: ${opt.db}（先に npm run collect を実行する）`);
const db = new DatabaseSync(opt.db, { readOnly: true });
const dir = join(opt.out, 'series');
mkdirSync(dir, { recursive: true });

const today = new Date().toISOString().slice(0, 10);
const SPARK = 24;
const list: SeriesInfo[] = [];
const moves: MovesFile = {};
const written = new Set<string>();
const select = db.prepare('SELECT * FROM observations WHERE series_id=? ORDER BY period_start');

for (const s of db.prepare('SELECT * FROM series ORDER BY series_id').all() as Record<string, any>[]) {
  const obs = select.all(s.series_id) as Record<string, any>[];
  const points: Point[] = obs.map(o => ({ start: o.period_start, value: o.value, status: o.status }));
  const valued = points.filter(p => p.value !== null);
  const last = valued.at(-1);
  if (!last) continue;
  const frequency = s.frequency as Frequency;
  const end = obs.find(o => o.period_start === last.start)!.period_end as string;
  list.push({
    id: s.series_id, indicatorId: s.indicator_id, name: s.name_ja, category: s.category, region: s.region, valueType: s.value_type,
    unit: s.unit, currency: s.currency, basePeriod: s.base_period, frequency, definition: s.definition_ja, compareGroup: s.compare_group,
    sourceId: s.source_id, sourceUrl: s.source_url, sourceCode: s.source_code, dataset: s.dataset_name ?? s.source_code,
    latest: { start: last.start, end, value: last.value!, status: last.status },
    prev: previousChange(valued, valued.length - 1, frequency), yoy: yearChange(valued, valued.length - 1, frequency),
    stale: isStale(end, frequency, today),
    spark: points.slice(0, points.indexOf(last) + 1).slice(-SPARK).map(p => p.value),
  });
  if (!isStale(end, frequency, today)) moves[s.series_id] = recentMoves(valued, frequency);
  const dates: (string | null)[] = [];
  const ref = (d: string | null) => { const i = dates.indexOf(d); return i >= 0 ? i : dates.push(d) - 1; };
  const file: SeriesFile = {
    id: s.series_id, dates,
    rows: obs.map(o => [o.period_start, o.period_end, o.value, o.status, ref(o.published_at), ref(o.fetched_at)]),
  };
  writeFileSync(join(dir, `${s.series_id}.json`), JSON.stringify(file));
  written.add(`${s.series_id}.json`);
}
// なくなった系列のファイルを残さない
for (const f of readdirSync(dir)) if (f.endsWith('.json') && !written.has(f)) rmSync(join(dir, f));

const sources = (db.prepare(`SELECT s.*,
    (SELECT max(finished_at) FROM fetch_runs r WHERE r.source_id=s.source_id AND r.status='success') ok,
    (SELECT max(finished_at) FROM fetch_runs r WHERE r.source_id=s.source_id) run,
    (SELECT CASE WHEN status='error' THEN error_message END FROM fetch_runs r WHERE r.source_id=s.source_id ORDER BY run_id DESC LIMIT 1) err
  FROM sources s WHERE EXISTS (SELECT 1 FROM fetch_runs r WHERE r.source_id=s.source_id) ORDER BY s.rowid`).all() as Record<string, any>[])
  .map((s): SourceInfo => ({
    id: s.source_id, name: s.name, homeUrl: s.home_url, license: s.license_note, credit: s.credit_text, allowLink: !!s.allow_link,
    lastSuccess: s.ok, lastRun: s.run, error: s.err,
  }));
const catalog: Catalog = { generatedAt: new Date().toISOString(), sources, series: list };
writeFileSync(join(opt.out, 'catalog.json'), JSON.stringify(catalog));
writeFileSync(join(opt.out, 'moves.json'), JSON.stringify(moves));
console.log(`出力: ${list.length}系列、${sources.length}情報源 -> ${opt.out}`);
