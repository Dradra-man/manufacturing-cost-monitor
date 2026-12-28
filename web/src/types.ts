import type { Category, Frequency, ObservationStatus } from '../../collector/types.ts';
export type { Category, Frequency, ObservationStatus };

export interface Point { start: string; value: number | null; status: ObservationStatus }
export interface Change { pct: number; from: string }

export interface SeriesInfo {
  id: string; indicatorId: string; name: string; category: Category; region: string;
  valueType: 'price' | 'index' | 'rate'; unit: string; currency: string | null; basePeriod: string | null;
  frequency: Frequency; definition: string; compareGroup: string | null;
  sourceId: string; sourceUrl: string; sourceCode: string;
  latest: { start: string; end: string; value: number; status: ObservationStatus };
  prev: Change | null; yoy: Change | null;
  stale: boolean; spark: (number | null)[];
}

export interface SourceInfo {
  id: string; name: string; homeUrl: string; license: string; credit: string; allowLink: boolean;
  lastSuccess: string | null; lastRun: string | null; error: string | null;
}

export interface Catalog { generatedAt: string; sources: SourceInfo[]; series: SeriesInfo[] }

/** rows: [期間の初日, 期間の末日, 値, 状態, 公表日の番号, 取得日時の番号] */
export interface SeriesFile {
  id: string; dates: (string | null)[];
  rows: [string, string, number | null, ObservationStatus, number, number][];
}
