import { useCallback, useEffect, useState } from 'react';
import { toCsv } from './calc.ts';
import { categoryName, FREQUENCY, provenance, regionName, STATUS } from './format.ts';
import type { Catalog, Category, MovesFile, SeriesFile, SeriesInfo, SourceInfo } from './types.ts';

export const MAX_COMPARE = 5;
/** 手動更新の実行画面。実行できるのはリポジトリの権限者だけ */
export const UPDATE_URL = 'https://github.com/Dradra-man/manufacturing-cost-intelligence/actions/workflows/update.yml';

async function load<T>(path: string): Promise<T> {
  const res = await fetch(path, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}
export const loadCatalog = () => load<Catalog>('data/catalog.json');
export const loadMoves = () => load<MovesFile>('data/moves.json');

const cache = new Map<string, Promise<SeriesFile>>();
export function loadSeries(id: string): Promise<SeriesFile> {
  let p = cache.get(id);
  if (!p) {
    p = load<SeriesFile>(`data/series/${encodeURIComponent(id)}.json`);
    p.catch(() => cache.delete(id));
    cache.set(id, p);
  }
  return p;
}

/** 複数系列の読み込み。切り替え中は前の内容を残す */
export function useSeries(ids: string[]) {
  const key = ids.join(',');
  const [state, set] = useState<{ files: Map<string, SeriesFile>; error: string | null }>({ files: new Map(), error: null });
  useEffect(() => {
    let live = true;
    Promise.all((key ? key.split(',') : []).map(loadSeries)).then(
      files => live && set({ files: new Map(files.map(f => [f.id, f])), error: null }),
      e => live && set(s => ({ ...s, error: (e as Error).message })));
    return () => { live = false; };
  }, [key]);
  return state;
}

/** 端末内に保存するID一覧。保存できない環境でも画面は動かす */
export function useIdList(name: string) {
  const [ids, set] = useState<string[]>(() => {
    try {
      const v: unknown = JSON.parse(localStorage.getItem(name) ?? '[]');
      return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
    } catch { return []; }
  });
  useEffect(() => { try { localStorage.setItem(name, JSON.stringify(ids)); } catch { /* 保存不可 */ } }, [name, ids]);
  const toggle = useCallback((id: string, max = Infinity) =>
    set(l => (l.includes(id) ? l.filter(x => x !== id) : l.length < max ? [...l, id] : l)), []);
  return [ids, toggle, set] as const;
}

/** 利用者が選んだカテゴリー別の代表指標。変更していないカテゴリーは初期設定を使う */
export function useRepresentatives(defaults: Record<Category, string[]>) {
  const [custom, set] = useState<Partial<Record<Category, string[]>>>(() => {
    try {
      const v = JSON.parse(localStorage.getItem('mci.representatives') ?? '{}') as Record<string, unknown>;
      return Object.fromEntries(Object.entries(v ?? {}).filter(([k, l]) => k in defaults && Array.isArray(l) && l.every(x => typeof x === 'string')));
    } catch { return {}; }
  });
  useEffect(() => { try { localStorage.setItem('mci.representatives', JSON.stringify(custom)); } catch { /* 保存不可 */ } }, [custom]);
  const update = (c: Category, ids: string[] | null) => set(old => { const { [c]: _, ...rest } = old; return ids ? { ...rest, [c]: ids } : rest; });
  return { get: (c: Category) => custom[c] ?? defaults[c], changed: (c: Category) => !!custom[c], update };
}

const HEAD = ['指標ID', '指標名', 'カテゴリー', '国・地域', '対象期間（開始）', '対象期間（終了）', '観測値', '単位', '通貨', '指数の基準', '更新頻度',
  '取得ステータス', '公表日', 'データ取得日時', '情報源', 'データセット名', '公表年（公表日が不明な場合は取得年）', '出典URL', '出典表示', '利用条件', '定義'];

export function csvRows(s: SeriesInfo, source: SourceInfo, file: SeriesFile, latestOnly = false): (string | number | null)[][] {
  const rows = latestOnly ? file.rows.filter(r => r[0] === s.latest.start) : file.rows;
  return rows.map(([start, end, value, status, pub, got]) => {
    const p = provenance(s, source, file.dates[pub] ?? null, file.dates[got]!);
    return [s.id, s.name, categoryName(s.category), regionName(s.region), start, end, value,
    s.unit, s.currency, s.basePeriod, FREQUENCY[s.frequency], STATUS[status], file.dates[pub] ?? null, file.dates[got] ?? null,
    source.name, s.dataset, p.year, s.sourceUrl, p.citation, source.license, s.definition];
  });
}

export function downloadCsv(name: string, rows: (string | number | null)[][]) {
  const url = URL.createObjectURL(new Blob([toCsv([HEAD, ...rows])], { type: 'text/csv;charset=utf-8' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
