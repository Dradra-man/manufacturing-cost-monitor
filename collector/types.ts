/** D=日次 T=旬次 W=週次 M=月次 Q=四半期 S=半期 A=年次 */
export type Frequency = 'D' | 'T' | 'W' | 'M' | 'Q' | 'S' | 'A';
export type Category = 'material' | 'labor' | 'energy' | 'fx' | 'logistics';
export type ObservationStatus = 'ok' | 'provisional' | 'missing';

export interface Series {
  id: string;
  indicatorId: string;
  name: string;
  category: Category;
  /** ISO 3166-1 alpha-2。国際市況は WLD、EU27か国は EU */
  region: string;
  valueType: 'price' | 'index' | 'rate';
  unit: string;
  currency: string | null;
  /** 指数の基準（例: 2020年=100） */
  basePeriod: string | null;
  frequency: Frequency;
  definition: string;
  /** 同じ値の系列どうしだけ、金額のまま比較できる */
  compareGroup: string | null;
  sourceUrl: string;
  sourceCode: string;
  /** 提供元でのデータセット名。省略時は情報源の dataset を使う */
  dataset?: string;
}

export interface Observation {
  seriesId: string;
  /** 対象期間の初日 YYYY-MM-DD */
  start: string;
  value: number | null;
  status: ObservationStatus;
  publishedAt: string | null;
}

export interface Collected {
  series: Series[];
  observations: Observation[];
  /** 処理は続行できるが確認が必要な事項 */
  warnings: string[];
}

export interface CollectContext {
  /** その系列で値がある期間の初日（昇順） */
  knownPeriods(seriesId: string): string[];
  /** 再取得が不要なファイルの保存先 */
  cacheDir: string;
  today: string;
}

export interface Source {
  id: string;
  name: string;
  homeUrl: string;
  dataset: string;
  license: string;
  credit: string;
  /** false の場合、画面では出典URLをリンクにせず文字で表示する */
  allowLink: boolean;
  /** 前回成功からこの日数が経過したら再取得する */
  intervalDays: number;
  /** 手動更新でも、前回成功からこの時間が経過するまで再取得しない */
  minHours?: number;
  collect(ctx: CollectContext): Promise<Collected>;
}
