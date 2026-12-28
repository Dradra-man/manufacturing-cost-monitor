import { useMemo, useState } from 'react';
import { Spark } from './Chart.tsx';
import { byFeatured, isFeatured } from './featured.ts';
import { CATEGORIES, FOCUS, formatPeriod, formatTime, formatValue, FREQUENCY, regionName } from './format.ts';
import { Delta, Star } from './parts.tsx';
import { csvRows, downloadCsv, loadSeries, MAX_COMPARE } from './store.ts';
import type { Catalog, Category, SeriesInfo, SourceInfo } from './types.ts';

export interface Filters { category: Category | 'all'; region: string; text: string; favorites: boolean; all: boolean }
interface Props {
  catalog: Catalog; sources: Map<string, SourceInfo>; filters: Filters; setFilters: (f: Filters) => void;
  favorites: string[]; onFavorite: (id: string) => void; compare: string[]; onCompare: (id: string) => void;
}
const PAGE = 30;
const fold = (s: string) => s.normalize('NFKC').toLowerCase();

export function Home({ catalog, sources, filters, setFilters, favorites, onFavorite, compare, onCompare }: Props) {
  const f = filters;
  const set = (p: Partial<Filters>) => setFilters({ ...f, ...p });
  const regions = useMemo(() => {
    const all = [...new Set(catalog.series.map(s => s.region))].filter(r => !FOCUS.includes(r) && r !== 'WLD' && r !== 'EU');
    return ['WLD', ...FOCUS, 'EU', ...all.sort((a, b) => regionName(a).localeCompare(regionName(b), 'ja'))];
  }, [catalog]);
  const haystack = useMemo(() => new Map(catalog.series.map(s =>
    [s.id, fold(`${s.name} ${regionName(s.region)} ${s.region} ${s.unit} ${s.currency ?? ''} ${sources.get(s.sourceId)!.name} ${s.sourceCode}`)])), [catalog, sources]);

  const words = fold(f.text).split(/\s+/).filter(Boolean);
  const narrowed = !!f.region || words.length > 0 || f.favorites;
  const featuredOnly = !narrowed && !f.all;
  const shown = catalog.series.filter(s => (!f.region || s.region === f.region) && (!f.favorites || favorites.includes(s.id))
    && words.every(w => haystack.get(s.id)!.includes(w)) && (!featuredOnly || isFeatured(s.id)));
  const order = (r: string) => (r === 'WLD' ? 0 : FOCUS.includes(r) ? 1 + FOCUS.indexOf(r) : r === 'EU' ? 5 : 6);
  const sorted = featuredOnly ? shown.sort(byFeatured)
    : shown.sort((a, b) => Number(a.stale) - Number(b.stale) || order(a.region) - order(b.region) || a.name.localeCompare(b.name, 'ja'));
  const groups = CATEGORIES.filter(([c]) => f.category === 'all' || f.category === c).map(([c, label]) => ({ c, label, list: sorted.filter(s => s.category === c) }));
  const count = groups.reduce((n, g) => n + g.list.length, 0);

  const [exporting, setExporting] = useState<string | null>(null);
  const exportList = async () => {
    setExporting('作成中');
    try {
      const list = groups.flatMap(g => g.list), rows = [];
      for (let i = 0; i < list.length; i += 20) {
        const part = list.slice(i, i + 20), files = await Promise.all(part.map(s => loadSeries(s.id)));
        rows.push(...part.flatMap((s, k) => csvRows(s, sources.get(s.sourceId)!, files[k]!, true)));
      }
      downloadCsv(`mci_latest_${catalog.generatedAt.slice(0, 10)}.csv`, rows);
      setExporting(null);
    } catch { setExporting('出力できませんでした'); }
  };

  return (
    <>
      <div className="filters">
        <input type="search" placeholder="指標名、国、情報源で検索" aria-label="キーワード検索" value={f.text} onChange={e => set({ text: e.target.value })} />
        <select aria-label="国・地域" value={f.region} onChange={e => set({ region: e.target.value })}>
          <option value="">すべての国・地域</option>
          {regions.map(r => <option key={r} value={r}>{regionName(r)}</option>)}
        </select>
        <button type="button" className="toggle" aria-pressed={f.favorites} onClick={() => set({ favorites: !f.favorites })}>★ お気に入り</button>
        <button type="button" disabled={!count || exporting === '作成中'} onClick={exportList}>{exporting ?? 'CSV出力（最新値）'}</button>
      </div>
      <div className="tabs" role="group" aria-label="カテゴリー">
        {([['all', 'すべて'], ...CATEGORIES] as [Filters['category'], string][]).map(([c, label]) => (
          <button type="button" key={c} aria-pressed={f.category === c} onClick={() => set({ category: c })}>{label}</button>))}
        <span className="count">{count}件</span>
        {!narrowed && <button type="button" className="link" onClick={() => set({ all: !f.all })}>{f.all ? '主要指標だけ表示' : `全${catalog.series.length}件を表示`}</button>}
      </div>
      {f.favorites && !favorites.length && <p className="notice">お気に入りはまだありません。一覧の☆で登録できます（この端末に保存）。</p>}
      {!count && !f.region && !f.favorites && <p className="notice">該当する指標はありません</p>}
      {groups.map(g => (g.list.length > 0 || (f.region && !words.length && !f.favorites)) && (
        <Group key={`${g.c}|${f.region}|${f.text}|${f.favorites}|${f.all}`} label={g.label} list={g.list} sources={sources} favorites={favorites} onFavorite={onFavorite} compare={compare} onCompare={onCompare}
          onImports={g.c === 'material' && ['CN', 'KR', 'ID'].includes(f.region) ? () => set({ region: '', text: `${regionName(f.region)}から`, category: 'material' }) : undefined} />))}
      <SourceStatus sources={catalog.sources} />
    </>
  );
}

function Group({ label, list, sources, favorites, onFavorite, compare, onCompare, onImports }: { label: string; list: SeriesInfo[]; onImports?: () => void } & Pick<Props, 'sources' | 'favorites' | 'onFavorite' | 'compare' | 'onCompare'>) {
  const [limit, setLimit] = useState(PAGE);
  return (
    <section>
      <h2>{label}</h2>
      {!list.length ? <p className="none">取得不可（利用できる無料の公開データがありません）</p> : (
        <table className="list">
          <thead><tr><th className="pick">比較</th><th>指標</th><th className="w-region">国・地域</th><th className="num w-value">最新値</th><th className="w-period">対象期間</th><th className="num w-delta">前期比</th><th className="num w-delta">前年比</th><th className="w-trend">推移</th><th className="w-src">情報源</th><th className="w-fav" /></tr></thead>
          <tbody>
            {list.slice(0, limit).map(s => {
              const on = compare.includes(s.id);
              return (
                <tr key={s.id}>
                  <td className="pick"><input type="checkbox" aria-label={`${s.name}（${regionName(s.region)}）を比較に追加`} checked={on} disabled={!on && compare.length >= MAX_COMPARE} title={!on && compare.length >= MAX_COMPARE ? `比較は${MAX_COMPARE}件まで` : undefined} onChange={() => onCompare(s.id)} /></td>
                  <td className="name"><a href={`#/series/${encodeURIComponent(s.id)}`}>{s.name}</a></td>
                  <td className="region">{regionName(s.region)}</td>
                  <td className="num value"><b>{formatValue(s.latest.value)}</b> <small>{s.unit}{s.basePeriod && `（${s.basePeriod}）`}</small></td>
                  <td className="period">{formatPeriod(s.latest.start, s.frequency)} <small>{FREQUENCY[s.frequency]}{s.latest.status === 'provisional' && '・速報'}</small>{s.stale && <em>古いデータ</em>}</td>
                  <td className="num d1" data-label="前期比"><Delta change={s.prev} frequency={s.frequency} /></td>
                  <td className="num d2" data-label="前年比"><Delta change={s.yoy} frequency={s.frequency} /></td>
                  <td className="trend"><Spark values={s.spark} /></td>
                  <td className="src"><small>{sources.get(s.sourceId)!.name}</small></td>
                  <td className="fav"><Star on={favorites.includes(s.id)} onClick={() => onFavorite(s.id)} name={s.name} /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {onImports && <button type="button" className="link" onClick={onImports}>日本がこの国から輸入した単価を見る</button>}
      {list.length > limit && <button type="button" className="more" onClick={() => setLimit(limit + 100)}>さらに表示（残り{list.length - limit}件）</button>}
    </section>
  );
}

function SourceStatus({ sources }: { sources: SourceInfo[] }) {
  const failed = sources.filter(s => s.error);
  return (
    <section>
      <h2>データ取得状況</h2>
      <p className={failed.length ? 'bad' : 'good'}>{failed.length ? `⚠ ${failed.length}件の情報源で取得に失敗。前回のデータを表示しています` : `✓ ${sources.length}件の情報源すべてで取得に成功`}</p>
      <details open={failed.length > 0}>
        <summary>情報源ごとの状況と利用条件</summary>
        <div className="scroll">
          <table className="plain">
            <thead><tr><th>情報源</th><th>状況</th><th>最終成功</th><th>出典・利用条件</th></tr></thead>
            <tbody>{sources.map(s => (
              <tr key={s.id}>
                <td>{s.allowLink ? <a href={s.homeUrl} target="_blank" rel="noreferrer">{s.name}</a> : s.name}</td>
                <td>{s.error ? <span className="bad">⚠ 失敗（{formatTime(s.lastRun)}）</span> : <span className="good">✓ 成功</span>}</td>
                <td>{formatTime(s.lastSuccess)}</td>
                <td><small>{s.credit}<br />{s.license}</small></td>
              </tr>))}</tbody>
          </table>
        </div>
      </details>
    </section>
  );
}
