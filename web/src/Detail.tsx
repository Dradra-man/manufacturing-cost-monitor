import { useMemo, useState } from 'react';
import { previousChange, rangeAvailable, RANGES, sliceRange, type RangeKey } from './calc.ts';
import { Chart } from './Chart.tsx';
import { categoryName, FOCUS, formatPeriod, formatTime, formatValue, FREQUENCY, provenance, regionName, STATUS } from './format.ts';
import { Delta, SourceLink, Star } from './parts.tsx';
import { csvRows, downloadCsv, MAX_COMPARE, useSeries } from './store.ts';
import type { Point, SeriesFile, SeriesInfo, SourceInfo } from './types.ts';

export const toPoints = (f: SeriesFile | undefined): Point[] => f?.rows.map(([start, , value, status]) => ({ start, value, status })) ?? [];

export function RangeButtons({ available, value, onChange }: { available: RangeKey[]; value: RangeKey | undefined; onChange: (k: RangeKey) => void }) {
  return (
    <div className="ranges" role="group" aria-label="表示期間">
      {RANGES.map(r => <button type="button" key={r.key} aria-pressed={r.key === value} disabled={!available.includes(r.key)}
        title={available.includes(r.key) ? undefined : 'この期間のデータがありません'} onClick={() => onChange(r.key)}>{r.label}</button>)}
    </div>
  );
}
/** 選択中の期間が使えないときは、1年に近い期間を選ぶ */
export const pickRange = (available: RangeKey[], wanted: RangeKey | null, fallback: RangeKey[] = ['1y', '3y', '5y', '6m', '3m', '1m']) =>
  wanted && available.includes(wanted) ? wanted : fallback.find(k => available.includes(k));

interface Props {
  series: SeriesInfo; source: SourceInfo; siblings: SeriesInfo[]; favorite: boolean; onFavorite: () => void;
  compared: boolean; full: boolean; onCompare: () => void; onCompareWith: (ids: string[]) => void;
}

export function Detail({ series: s, source, siblings, favorite, onFavorite, compared, full, onCompare, onCompareWith }: Props) {
  const { files, error } = useSeries([s.id]);
  const file = files.get(s.id);
  const [wanted, setWanted] = useState<RangeKey | null>(null);
  const [limit, setLimit] = useState(24);
  const points = useMemo(() => toPoints(file), [file]);
  const available = RANGES.map(r => r.key).filter(k => rangeAvailable(points, k, s.latest.start));
  const range = pickRange(available, wanted, s.frequency === 'A' || s.frequency === 'S' || s.frequency === 'Q' ? ['5y', '3y', '1y'] : undefined);
  const lines = useMemo(() => [{ id: s.id, label: s.name, frequency: s.frequency, points: range ? sliceRange(points, range, s.latest.start) : points }], [s, points, range]);
  const history = useMemo(() => {
    const valued = points.filter(p => p.value !== null), at = new Map(valued.map((p, i) => [p.start, i]));
    return (file?.rows ?? []).map(r => ({ r, change: at.has(r[0]) ? previousChange(valued, at.get(r[0])!, s.frequency) : null })).reverse();
  }, [file, points, s.frequency]);
  const row = file?.rows.find(r => r[0] === s.latest.start);
  const origin = file && row && provenance(s, source, file.dates[row[4]] ?? null, file.dates[row[5]]!);
  const near = [...siblings].sort((a, b) => (FOCUS.indexOf(a.region) + 1 || 99) - (FOCUS.indexOf(b.region) + 1 || 99) || Number(a.stale) - Number(b.stale));
  const partners = new Set(siblings.map(x => x.region)).size <= 1 && siblings.some(x => x.region === s.region);

  return (
    <>
      <p className="crumb"><a href="#/list">指標一覧</a> / {categoryName(s.category)}</p>
      <div className="title">
        <h1>{s.name}<small>{regionName(s.region)}</small></h1>
        <div className="actions">
          <Star on={favorite} onClick={onFavorite} name={s.name} />
          <button type="button" aria-pressed={compared} disabled={!compared && full} title={!compared && full ? `比較は${MAX_COMPARE}件まで` : undefined} onClick={onCompare}>{compared ? '比較から外す' : '比較に追加'}</button>
          <button type="button" disabled={!file} onClick={() => file && downloadCsv(`${s.id}.csv`, csvRows(s, source, file))}>CSV出力</button>
        </div>
      </div>
      <dl className="stats">
        <div><dt>最新値</dt><dd>{formatValue(s.latest.value)} <small>{s.unit}</small></dd></div>
        <div><dt>対象期間</dt><dd>{formatPeriod(s.latest.start, s.frequency)} <small>{FREQUENCY[s.frequency]}{s.latest.status === 'provisional' && '・速報'}{s.stale && '・古いデータ'}</small></dd></div>
        <div><dt>前期比</dt><dd><Delta change={s.prev} frequency={s.frequency} /></dd></div>
        <div><dt>前年比</dt><dd><Delta change={s.yoy} frequency={s.frequency} /></dd></div>
      </dl>
      {source.error && <p className="notice warn">⚠ 最新の取得に失敗したため、{formatTime(source.lastSuccess)} に取得したデータを表示しています。</p>}
      {error && <p className="notice error">過去データを読み込めませんでした（{error}）</p>}
      <section>
        <RangeButtons available={available} value={range} onChange={setWanted} />
        {file && <Chart lines={lines} unit={`${s.unit}${s.basePeriod ? `（${s.basePeriod}）` : ''}`} />}
      </section>
      {near.length > 0 && (
        <section>
          <h2>{partners ? '同じ品目の輸入元別' : '同じ指標の国・地域別'}</h2>
          <p className="chips">
            <a className="button" href="#/compare" onClick={() => onCompareWith([s.id, ...near.filter(x => !x.stale).slice(0, MAX_COMPARE - 1).map(x => x.id)])}>並べて比較</a>
            {near.slice(0, 40).map(x => <a key={x.id} href={`#/series/${encodeURIComponent(x.id)}`}>{partners ? x.name : regionName(x.region)}</a>)}
          </p>
        </section>
      )}
      <section>
        <h2>統計の定義と出典</h2>
        <dl className="meta">
          <dt>定義</dt><dd>{s.definition}</dd>
          <dt>情報源</dt><dd>{source.name}</dd>
          <dt>データセット名</dt><dd>{s.dataset}</dd>
          <dt>公表年</dt><dd>{origin ? <>{origin.year}年{origin.yearIsFetched && '（取得した版の年。公表日は未取得）'}</> : '-'}</dd>
          <dt>出典表示</dt><dd>{origin?.citation ?? source.credit}</dd>
          <dt>出典URL</dt><dd><SourceLink source={source} url={s.sourceUrl} /></dd>
          <dt>系列コード</dt><dd>{s.sourceCode}</dd>
          <dt>指標ID</dt><dd>{s.id}</dd>
          <dt>利用条件</dt><dd>{source.license}</dd>
          <dt>取得日</dt><dd>{formatTime(source.lastSuccess)}</dd>
        </dl>
      </section>
      {file && (
        <section>
          <h2>過去データ</h2>
          <div className="scroll">
            <table className="plain">
              <thead><tr><th>対象期間</th><th className="num">値（{s.unit}）</th><th className="num">前期比</th><th>状態</th><th>公表日</th><th>取得日時</th></tr></thead>
              <tbody>{history.slice(0, limit).map(({ r, change }) => (
                <tr key={r[0]}>
                  <td>{formatPeriod(r[0], s.frequency)}</td><td className="num">{r[2] === null ? '欠測' : formatValue(r[2])}</td>
                  <td className="num"><Delta change={change} frequency={s.frequency} /></td><td>{STATUS[r[3]]}</td>
                  <td>{file.dates[r[4]]?.replaceAll('-', '/') ?? '-'}</td><td>{formatTime(file.dates[r[5]] ?? null)}</td>
                </tr>))}</tbody>
            </table>
          </div>
          {history.length > limit && <button type="button" className="more" onClick={() => setLimit(limit + 200)}>さらに表示（残り{history.length - limit}件）</button>}
        </section>
      )}
    </>
  );
}
