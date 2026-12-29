import { DatabaseSync } from 'node:sqlite';
import { nextPeriod, periodEnd } from './period.ts';
import type { Collected, Frequency, Source } from './types.ts';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS sources (
  source_id TEXT PRIMARY KEY, name TEXT NOT NULL, home_url TEXT NOT NULL,
  license_note TEXT NOT NULL, credit_text TEXT NOT NULL, allow_link INTEGER NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS series (
  series_id TEXT PRIMARY KEY, indicator_id TEXT NOT NULL, name_ja TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('material','labor','energy','fx','logistics')),
  region TEXT NOT NULL, value_type TEXT NOT NULL CHECK (value_type IN ('price','index','rate')),
  unit TEXT NOT NULL, currency TEXT, base_period TEXT,
  frequency TEXT NOT NULL CHECK (frequency IN ('D','T','W','M','Q','S','A')),
  definition_ja TEXT NOT NULL, compare_group TEXT,
  source_id TEXT NOT NULL REFERENCES sources, source_url TEXT NOT NULL, source_code TEXT NOT NULL,
  dataset_name TEXT
) STRICT;
CREATE TABLE IF NOT EXISTS observations (
  series_id TEXT NOT NULL REFERENCES series, period_start TEXT NOT NULL, period_end TEXT NOT NULL,
  value REAL, status TEXT NOT NULL CHECK (status IN ('ok','provisional','missing')),
  published_at TEXT, fetched_at TEXT NOT NULL,
  PRIMARY KEY (series_id, period_start),
  CHECK ((value IS NULL) = (status = 'missing'))
) STRICT, WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS fetch_runs (
  run_id INTEGER PRIMARY KEY, source_id TEXT NOT NULL REFERENCES sources,
  started_at TEXT NOT NULL, finished_at TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('success','error')),
  rows_upserted INTEGER NOT NULL, warnings TEXT, error_message TEXT
) STRICT;
`;

export class Store {
  readonly db: DatabaseSync;
  constructor(path: string) {
    this.db = new DatabaseSync(path);
    this.db.exec('PRAGMA foreign_keys = ON;' + SCHEMA);
    // 以前のデータベースに列を追加する
    if (!this.db.prepare("SELECT 1 FROM pragma_table_info('series') WHERE name='dataset_name'").get()) {
      this.db.exec('ALTER TABLE series ADD COLUMN dataset_name TEXT');
    }
  }

  registerSource(s: Source) {
    this.db.prepare(`INSERT INTO sources VALUES (?,?,?,?,?,?) ON CONFLICT(source_id) DO UPDATE SET
      name=excluded.name, home_url=excluded.home_url, license_note=excluded.license_note,
      credit_text=excluded.credit_text, allow_link=excluded.allow_link`)
      .run(s.id, s.name, s.homeUrl, s.license, s.credit, s.allowLink ? 1 : 0);
  }

  knownPeriods(seriesId: string): string[] {
    return this.db.prepare('SELECT period_start p FROM observations WHERE series_id=? AND value IS NOT NULL ORDER BY 1')
      .all(seriesId).map(r => r.p as string);
  }

  lastSuccess(sourceId: string): string | null {
    const r = this.db.prepare("SELECT max(finished_at) t FROM fetch_runs WHERE source_id=? AND status='success'").get(sourceId);
    return (r?.t as string | null) ?? null;
  }

  /** データセット名をまだ1件も記録していない */
  lacksDataset(sourceId: string): boolean {
    return !this.db.prepare('SELECT 1 FROM series WHERE source_id=? AND dataset_name IS NOT NULL').get(sourceId);
  }

  /** 1情報源分をまとめて登録する。途中で失敗したら全て取り消し、前回のデータを残す */
  save(source: Source, data: Collected, fetchedAt: string): number {
    if (!data.observations.some(o => o.value !== null)) throw new Error('取得件数が0件');
    const freq = new Map<string, Frequency>(data.series.map(s => [s.id, s.frequency]));
    const upSeries = this.db.prepare(`INSERT INTO series VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(series_id) DO UPDATE SET indicator_id=excluded.indicator_id, name_ja=excluded.name_ja,
      category=excluded.category, region=excluded.region, value_type=excluded.value_type, unit=excluded.unit,
      currency=excluded.currency, base_period=excluded.base_period, frequency=excluded.frequency,
      definition_ja=excluded.definition_ja, compare_group=excluded.compare_group,
      source_url=excluded.source_url, source_code=excluded.source_code, dataset_name=excluded.dataset_name`);
    // 取得済みの値を欠測で消さない
    const upObs = this.db.prepare(`INSERT INTO observations VALUES (?,?,?,?,?,?,?)
      ON CONFLICT(series_id, period_start) DO UPDATE SET value=excluded.value, status=excluded.status,
      published_at=excluded.published_at, fetched_at=excluded.fetched_at
      WHERE excluded.value IS NOT NULL OR observations.value IS NULL`);
    this.db.exec('BEGIN');
    try {
      for (const s of data.series) {
        upSeries.run(s.id, s.indicatorId, s.name, s.category, s.region, s.valueType, s.unit, s.currency,
          s.basePeriod, s.frequency, s.definition, s.compareGroup, source.id, s.sourceUrl, s.sourceCode, s.dataset ?? source.dataset);
      }
      // 今回の取得に含まれない過去の系列にも、データセット名を付ける
      this.db.prepare('UPDATE series SET dataset_name=? WHERE source_id=? AND dataset_name IS NULL').run(source.dataset, source.id);
      let rows = 0;
      for (const o of data.observations) {
        const f = freq.get(o.seriesId);
        if (!f) throw new Error(`系列の定義がない: ${o.seriesId}`);
        rows += Number(upObs.run(o.seriesId, o.start, periodEnd(o.start, f), o.value, o.status, o.publishedAt, fetchedAt).changes);
      }
      for (const [id, f] of freq) if (f !== 'D' && f !== 'W') this.fillGaps(id, f, fetchedAt);
      this.db.exec('COMMIT');
      return rows;
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
  }

  /** 最初と最後の観測値の間で抜けている期間を「欠測」として登録する */
  private fillGaps(seriesId: string, freq: Frequency, fetchedAt: string) {
    const have = this.knownPeriods(seriesId);
    if (have.length < 2) return;
    const set = new Set(have), last = have.at(-1)!;
    const ins = this.db.prepare("INSERT OR IGNORE INTO observations VALUES (?,?,?,NULL,'missing',NULL,?)");
    for (let p = have[0]!; p < last; p = nextPeriod(p, freq)) {
      if (!set.has(p)) ins.run(seriesId, p, periodEnd(p, freq), fetchedAt);
    }
  }

  logRun(sourceId: string, startedAt: string, rows: number, warnings: string[], error: string | null) {
    this.db.prepare('INSERT INTO fetch_runs (source_id,started_at,finished_at,status,rows_upserted,warnings,error_message) VALUES (?,?,?,?,?,?,?)')
      .run(sourceId, startedAt, new Date().toISOString(), error ? 'error' : 'success', rows,
        warnings.length ? warnings.join('\n') : null, error);
  }
}
