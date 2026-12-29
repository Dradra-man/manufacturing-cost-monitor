import { useEffect, useMemo, useState } from 'react';
import { defaultGroup, indexSeries, rangeAvailable, RANGES, rankingGroups, SPANS, spansFor, topMoves, type Ranked, type RangeKey } from './calc.ts';
import { Chart, COLORS, Spark } from './Chart.tsx';
import { pickRange, RangeButtons, toPoints } from './Detail.tsx';
import { isFeatured, REPRESENTATIVES, TREND_SETS } from './featured.ts';
import { CATEGORIES, formatPeriod, formatTime, formatValue, FREQUENCY, regionName, seriesLabel } from './format.ts';
import { Delta, Picker, Star } from './parts.tsx';
import { loadMoves, UPDATE_URL, useRepresentatives, useSeries } from './store.ts';
import type { Catalog, Category, Frequency, MovesFile, SeriesInfo, Span } from './types.ts';

const MAX_REPS = 5;
const HOME_FAVORITES = 6;
const href = (id: string) => `#/series/${encodeURIComponent(id)}`;

interface Props {
  catalog: Catalog; byId: Map<string, SeriesInfo>; favorites: string[]; onFavorite: (id: string) => void; onCompareWith: (ids: string[]) => void;
}

export function Home({ catalog, byId, favorites, onFavorite, onCompareWith }: Props) {
  const reps = useRepresentatives(REPRESENTATIVES);
  const saved = favorites.filter(id => byId.has(id));
  return (
    <>
      <h1 className="sr">ホーム</h1>
      <div className="cards">
        {CATEGORIES.map(([c, label]) => (
          <CategoryCard key={c} category={c} label={label} catalog={catalog} byId={byId} ids={reps.get(c)} changed={reps.changed(c)} onChange={ids => reps.update(c, ids)} />))}
        <StatusCard catalog={catalog} />
      </div>
      <Trend byId={byId} onCompareWith={onCompareWith} />
      <RankingPanel catalog={catalog} byId={byId} />
      <section>
        <div className="head"><h2>お気に入り</h2>{saved.length > HOME_FAVORITES && <a href="#/favorites">すべて見る（{saved.length}件）</a>}</div>
        <FavoriteCards list={saved.slice(0, HOME_FAVORITES).map(id => byId.get(id)!)} onFavorite={onFavorite} />
      </section>
    </>
  );
}

const Period = ({ s }: { s: SeriesInfo }) => (
  <>{formatPeriod(s.latest.start, s.frequency)} {FREQUENCY[s.frequency]}{s.latest.status === 'provisional' && '・速報'}{s.stale && <em>古いデータ</em>}</>
);
const Deltas = ({ s }: { s: SeriesInfo }) => (
  <span className="deltas"><span>前期比 <Delta change={s.prev} frequency={s.frequency} /></span><span>前年比 <Delta change={s.yoy} frequency={s.frequency} /></span></span>
);

function CategoryCard({ category, label, catalog, byId, ids, changed, onChange }: {
  category: Category; label: string; catalog: Catalog; byId: Map<string, SeriesInfo>; ids: string[]; changed: boolean; onChange: (ids: string[] | null) => void;
}) {
  const [editing, setEditing] = useState(false);
  const list = ids.map(id => byId.get(id)).filter(s => s !== undefined);
  const now = list.map(s => s.id);
  return (
    <section className="card">
      <div className="head"><h2>{label}</h2><button type="button" className="link" aria-expanded={editing} onClick={() => setEditing(!editing)}>{editing ? '完了' : '指標を変更'}</button></div>
      {editing && (
        <div className="edit">
          <Picker series={catalog.series.filter(s => s.category === category && !now.includes(s.id))} disabled={now.length >= MAX_REPS} label={`${label}の代表指標を検索`}
            placeholder={now.length >= MAX_REPS ? `${MAX_REPS}件までです` : '指標名や国名で検索して追加'} onPick={id => onChange([...now, id])} />
          {changed && <button type="button" className="link" onClick={() => onChange(null)}>初期設定に戻す</button>}
        </div>
      )}
      {!list.length && <p className="none">代表指標が選ばれていません</p>}
      <ul className="reps">{list.map(s => (
        <li key={s.id}>
          <div><a href={href(s.id)}>{s.name}</a><small>{regionName(s.region)}・<Period s={s} />{s.basePeriod && `・${s.basePeriod}`}</small></div>
          <Spark values={s.spark} width={64} height={30} />
          <div className="right"><span><b>{formatValue(s.latest.value)}</b> <small>{s.unit}</small></span><Deltas s={s} /></div>
          {editing && <button type="button" className="x" aria-label={`${seriesLabel(s)}を外す`} onClick={() => onChange(now.filter(i => i !== s.id))}>×</button>}
        </li>))}</ul>
    </section>
  );
}

function StatusCard({ catalog }: { catalog: Catalog }) {
  const failed = catalog.sources.filter(s => s.error);
  const last = catalog.sources.map(s => s.lastSuccess).filter(x => x !== null).sort().at(-1) ?? null;
  return (
    <section className="card">
      <div className="head"><h2>データ更新状況</h2><a href="#/list/status">情報源ごとの状況</a></div>
      <dl className="status">
        <div className="wide"><dt>最終取得日時</dt><dd>{formatTime(last)}</dd></div>
        <div className="wide"><dt>収録指標数</dt><dd>{catalog.series.length.toLocaleString()} <small>国・地域別に数えた系列</small></dd></div>
        <div><dt>取得成功</dt><dd className="good">✓ {catalog.sources.length - failed.length} <small>情報源</small></dd></div>
        <div><dt>取得失敗</dt><dd className={failed.length ? 'bad' : ''}>{failed.length > 0 && '⚠ '}{failed.length} <small>情報源</small></dd></div>
      </dl>
      {failed.length > 0 && <p className="bad small">{failed.map(s => s.name).join('、')}は前回のデータを表示中</p>}
      <p className="manual"><a className="button" href={UPDATE_URL} target="_blank" rel="noreferrer">手動更新</a><small>毎日1回自動更新（時刻は前後します）。手動更新はGitHubの画面で「Run workflow」を押す（管理者のみ）</small></p>
    </section>
  );
}

function Trend({ byId, onCompareWith }: { byId: Map<string, SeriesInfo>; onCompareWith: (ids: string[]) => void }) {
  const [setKey, setSetKey] = useState(TREND_SETS[0]!.key);
  const [wanted, setWanted] = useState<RangeKey | null>(null);
  const [baseInput, setBase] = useState('');
  const current = TREND_SETS.find(t => t.key === setKey)!;
  const items = useMemo(() => current.items.filter(([id]) => byId.has(id)), [current, byId]);
  const { files, error } = useSeries(items.map(i => i[0]));
  const ready = items.length > 0 && items.every(([id]) => files.has(id));
  const input = useMemo(() => (ready ? items.map(([id]) => ({ id, frequency: byId.get(id)!.frequency, points: toPoints(files.get(id)) })) : []), [ready, items, files, byId]);
  const latest = items.map(([id]) => byId.get(id)!.latest.start).sort().at(-1) ?? '';
  const available = RANGES.map(r => r.key).filter(k => input.some(s => rangeAvailable(s.points, k, latest)));
  const range = pickRange(available, wanted, ['3y', '1y', '5y', '6m', '3m', '1m']);
  const { base, points } = useMemo(() => indexSeries(input, range, latest, baseInput), [input, range, latest, baseInput]);
  const lines = useMemo(() => input.map((s, i) => ({ id: s.id, label: items[i]![1], frequency: s.frequency, points: points[i]! })), [input, items, points]);

  return (
    <section>
      <div className="head"><h2>主要指標の推移（基準時点=100）</h2><a href="#/compare" onClick={() => onCompareWith(items.map(i => i[0]))}>比較画面で開く</a></div>
      <div className="controls">
        <div className="ranges" role="group" aria-label="指標の組み合わせ">{TREND_SETS.map(t => <button type="button" key={t.key} aria-pressed={t.key === setKey} onClick={() => setSetKey(t.key)}>{t.label}</button>)}</div>
        <RangeButtons available={available} value={range} onChange={setWanted} />
        <label>基準時点 <input type="month" value={baseInput || base.slice(0, 7)} max={latest.slice(0, 7)} onChange={e => setBase(e.target.value)} /></label>
        {baseInput && <button type="button" className="link" onClick={() => setBase('')}>自動に戻す</button>}
      </div>
      {error && <p className="notice error">データを読み込めませんでした（{error}）</p>}
      {ready && (
        <>
          <ul className="legend row">{lines.map((l, i) => {
            const last = l.points.filter(p => p.value !== null).at(-1);
            return (
              <li key={l.id}><i style={{ background: COLORS[i] }} /><a href={href(l.id)}>{l.label}</a>
                {last ? <Delta change={{ pct: last.value! - 100, from: base }} frequency={l.frequency} /> : <em>基準時点のデータなし</em>}</li>
            );
          })}</ul>
          <Chart lines={lines} unit={`${base.slice(0, 7).replace('-', '/')} = 100`} baseline={100} />
          <p className="muted small note">{current.note}。対象期間は最新 {latest.slice(0, 7).replace('-', '/')} まで。凡例の%は基準時点からの変動率。</p>
        </>
      )}
    </section>
  );
}

const ORDER: Frequency[] = ['D', 'T', 'W', 'M', 'Q', 'S', 'A'];

function RankingPanel({ catalog, byId }: { catalog: Catalog; byId: Map<string, SeriesInfo> }) {
  const [moves, setMoves] = useState<MovesFile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [category, setCategory] = useState<Category | 'all'>('all');
  const [wantedFrequency, setFrequency] = useState<Frequency | null>(null);
  const [wantedSpan, setSpan] = useState<Span>('prev');
  const [wide, setWide] = useState(false);
  const [wantedGroup, setGroup] = useState('');
  useEffect(() => { loadMoves().then(setMoves, e => setError((e as Error).message)); }, []);

  const pool = useMemo(() => catalog.series.filter(s => moves?.[s.id] && (category === 'all' || s.category === category) && (wide || isFeatured(s.id))), [catalog, moves, category, wide]);
  const counts = new Map(ORDER.map(f => [f, pool.filter(s => s.frequency === f).length]));
  const frequencies = ORDER.filter(f => counts.get(f)! > 0);
  // 既定は月次。月次が5件に満たなければ、系列が最も多い頻度にする
  const usual = counts.get('M')! >= 5 ? 'M' : [...frequencies].sort((a, b) => counts.get(b)! - counts.get(a)!)[0];
  const frequency = wantedFrequency && frequencies.includes(wantedFrequency) ? wantedFrequency : usual;
  const spans = frequency ? spansFor(frequency) : [];
  const span = spans.includes(wantedSpan) ? wantedSpan : 'prev';
  const groups = useMemo(() => rankingGroups(pool.filter(s => s.frequency === frequency).map(s => [s.id, moves![s.id]!]), span), [pool, frequency, span, moves]);
  const group = groups.find(g => `${g.start}|${g.from}` === wantedGroup) ?? defaultGroup(groups);
  const total = frequency ? counts.get(frequency)! : 0;
  const up = group ? topMoves(group.list, 1) : [], down = group ? topMoves(group.list, -1) : [];
  const max = Math.max(...[...up, ...down].map(r => Math.abs(r.pct)), 0);

  return (
    <section>
      <h2>価格変動ランキング</h2>
      <div className="controls selects">
        <label>カテゴリー <select aria-label="カテゴリー" value={category} onChange={e => setCategory(e.target.value as Category | 'all')}><option value="all">すべて</option>{CATEGORIES.map(([c, l]) => <option key={c} value={c}>{l}</option>)}</select></label>
        <label>更新頻度 <select aria-label="更新頻度" value={frequency ?? ''} onChange={e => setFrequency(e.target.value as Frequency)}>{frequencies.map(f => <option key={f} value={f}>{FREQUENCY[f]}（{counts.get(f)}件）</option>)}</select></label>
        <label>比較期間 <select aria-label="比較期間" value={span} onChange={e => setSpan(e.target.value as Span)}>{SPANS.filter(s => spans.includes(s.key)).map(s => <option key={s.key} value={s.key}>{s.label}</option>)}</select></label>
        <label>対象期間 <select aria-label="対象期間" value={group ? `${group.start}|${group.from}` : ''} onChange={e => setGroup(e.target.value)}>{groups.map(g => <option key={`${g.start}|${g.from}`} value={`${g.start}|${g.from}`}>{formatPeriod(g.start, frequency!)}（{formatPeriod(g.from, frequency!)}比、{g.list.length}件）</option>)}</select></label>
        <label>集計範囲 <select aria-label="集計範囲" value={wide ? 'all' : 'main'} onChange={e => setWide(e.target.value === 'all')}><option value="main">主要指標</option><option value="all">全指標</option></select></label>
      </div>
      {error && <p className="notice error">データを読み込めませんでした（{error}）</p>}
      {moves && !group && <p className="none">この条件で比較できるデータはありません</p>}
      {group && (
        <>
          <p className="small muted">{FREQUENCY[frequency!]}・{formatPeriod(group.start, frequency!)} と {formatPeriod(group.from, frequency!)} の比較。対象 {group.list.length}件{total > group.list.length && `（期間が一致しない${total - group.list.length}件を除外）`}</p>
          <div className="ranking">
            <Board title="上昇率 上位5件" list={up} max={max} byId={byId} />
            <Board title="下落率 上位5件" list={down} max={max} byId={byId} down />
          </div>
        </>
      )}
    </section>
  );
}

function Board({ title, list, max, byId, down }: { title: string; list: Ranked[]; max: number; byId: Map<string, SeriesInfo>; down?: boolean }) {
  return (
    <div>
      <h3>{title}</h3>
      {!list.length && <p className="none">{down ? '下落した指標はありません' : '上昇した指標はありません'}</p>}
      <ol>{list.map(r => {
        const s = byId.get(r.id)!;
        return (
          <li key={r.id}>
            <div><a href={href(r.id)}>{s.name}</a><small>{regionName(s.region)}・{formatValue(r.value)} {s.unit}{r.provisional && '・速報'}</small></div>
            <b className={down ? 'down' : 'up'}>{down ? '▼' : '▲+'}{(Math.round(r.pct * 10) / 10).toFixed(1)}%</b>
            <i className={down ? 'bar down' : 'bar'} style={{ width: `${Math.max(1, Math.abs(r.pct) / max * 100)}%` }} />
          </li>
        );
      })}</ol>
    </div>
  );
}

export function FavoriteCards({ list, onFavorite }: { list: SeriesInfo[]; onFavorite: (id: string) => void }) {
  if (!list.length) return <p className="none">お気に入りはまだありません。<a href="#/list">指標一覧</a>の☆で登録できます（この端末に保存）。</p>;
  return (
    <ul className="favorites">{list.map(s => (
      <li key={s.id}>
        <div className="head"><div><a href={href(s.id)}>{s.name}</a><small>{regionName(s.region)}・<Period s={s} /></small></div><Star on onClick={() => onFavorite(s.id)} name={s.name} /></div>
        <div className="big"><b>{formatValue(s.latest.value)}</b> <small>{s.unit}{s.basePeriod && `（${s.basePeriod}）`}</small></div>
        <Deltas s={s} />
        <Spark values={s.spark} width={280} height={56} />
        <small className="muted">直近{s.spark.length}期の推移（{FREQUENCY[s.frequency]}）</small>
      </li>))}</ul>
  );
}
