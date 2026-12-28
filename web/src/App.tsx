import { useEffect, useMemo, useState } from 'react';
import { Compare } from './Compare.tsx';
import { Detail } from './Detail.tsx';
import { formatTime } from './format.ts';
import { FavoriteCards, Home } from './Home.tsx';
import { List, type Filters } from './List.tsx';
import { loadCatalog, MAX_COMPARE, useIdList } from './store.ts';
import type { Catalog } from './types.ts';

function useHash() {
  const [hash, set] = useState(location.hash);
  useEffect(() => {
    const on = () => { set(location.hash); scrollTo(0, 0); };
    addEventListener('hashchange', on);
    return () => removeEventListener('hashchange', on);
  }, []);
  return hash.replace(/^#\/?/, '');
}

export function App() {
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [favorites, toggleFavorite] = useIdList('mci.favorites');
  const [compare, toggleCompare, setCompare] = useIdList('mci.compare');
  const [filters, setFilters] = useState<Filters>({ category: 'all', region: '', text: '', favorites: false, all: false });
  const route = useHash();
  useEffect(() => { loadCatalog().then(setCatalog, e => setError((e as Error).message)); }, []);

  const byId = useMemo(() => new Map(catalog?.series.map(s => [s.id, s])), [catalog]);
  const sources = useMemo(() => new Map(catalog?.sources.map(s => [s.id, s])), [catalog]);
  // 廃止された系列は無視する
  const picked = compare.filter(id => byId.has(id)), saved = favorites.filter(id => byId.has(id));

  const lastRun = catalog?.sources.map(s => s.lastSuccess).filter(x => x !== null).sort().at(-1) ?? null;
  const old = catalog && (!lastRun || Date.now() - Date.parse(lastRun) > 3 * 86_400_000);
  const [page, id] = [route.split('/')[0], decodeURIComponent(route.split('/').slice(1).join('/'))];

  const tabs: [string, string][] = [['', 'ホーム'], ['list', '指標一覧'], ['compare', `比較${picked.length ? `（${picked.length}）` : ''}`], ['favorites', 'お気に入り']];
  let body;
  if (error) body = <p className="notice error">データを読み込めませんでした（{error}）。時間をおいて再読み込みしてください。</p>;
  else if (!catalog) body = <p className="notice">読み込み中</p>;
  else if (page === 'series') {
    const series = byId.get(id);
    body = series
      ? <Detail key={id} series={series} source={sources.get(series.sourceId)!} siblings={catalog.series.filter(s => s.indicatorId === series.indicatorId && s.id !== id)}
          favorite={favorites.includes(id)} onFavorite={() => toggleFavorite(id)} compared={picked.includes(id)}
          full={picked.length >= MAX_COMPARE} onCompare={() => toggleCompare(id, MAX_COMPARE)} onCompareWith={setCompare} />
      : <p className="notice error">指標が見つかりません。<a href="#/list">指標一覧へ戻る</a></p>;
  } else if (page === 'compare') body = <Compare catalog={catalog} ids={picked} onToggle={i => toggleCompare(i, MAX_COMPARE)} onClear={() => setCompare([])} />;
  else if (page === 'list') body = <List catalog={catalog} sources={sources} filters={filters} setFilters={setFilters} favorites={favorites} onFavorite={toggleFavorite}
    compare={picked} onCompare={i => toggleCompare(i, MAX_COMPARE)} openStatus={id === 'status'} />;
  else if (page === 'favorites') body = (
    <>
      <h1>お気に入り</h1>
      <section><FavoriteCards list={saved.map(i => byId.get(i)!)} onFavorite={toggleFavorite} /></section>
    </>
  );
  else body = <Home catalog={catalog} byId={byId} favorites={saved} onFavorite={toggleFavorite} onCompareWith={setCompare} />;

  return (
    <>
      <header>
        <div className="wrap">
          <a className="brand" href="#/">Manufacturing Cost Intelligence</a>
          <nav>
            {tabs.map(([key, label]) => <a key={key} href={`#/${key}`} aria-current={page === key ? 'page' : undefined}>{label}</a>)}
          </nav>
          <span className="updated">最終取得 {formatTime(lastRun)}</span>
        </div>
      </header>
      <main className="wrap">
        {old && <p className="notice warn">⚠ 3日以上データが更新されていません。表示は前回取得した値です。</p>}
        {body}
      </main>
    </>
  );
}
