import { useMemo, useState } from 'react';
import { canCompareRaw, rangeAvailable, RANGES, rebase, sliceRange, type RangeKey } from './calc.ts';
import { Chart, COLORS } from './Chart.tsx';
import { pickRange, RangeButtons, toPoints } from './Detail.tsx';
import { formatPeriod, formatValue, FREQUENCY, regionName } from './format.ts';
import { csvRows, downloadCsv, MAX_COMPARE, useSeries } from './store.ts';
import type { Catalog, SeriesInfo } from './types.ts';

const label = (s: SeriesInfo) => `${s.name}（${regionName(s.region)}）`;

export function Compare({ catalog, ids, onToggle, onClear }: { catalog: Catalog; ids: string[]; onToggle: (id: string) => void; onClear: () => void }) {
  const picked = useMemo(() => ids.map(id => catalog.series.find(s => s.id === id)!), [catalog, ids.join()]);
  const { files, error } = useSeries(ids);
  const [wanted, setWanted] = useState<RangeKey | null>(null);
  const [raw, setRaw] = useState(false);
  const [baseInput, setBase] = useState('');
  const [text, setText] = useState('');

  const rawOk = canCompareRaw(picked);
  const useRaw = raw && rawOk;
  const latest = picked.map(s => s.latest.start).sort().at(-1) ?? '';
  const all = useMemo(() => new Map(picked.map(s => [s.id, toPoints(files.get(s.id))])), [picked, files]);
  const available = RANGES.map(r => r.key).filter(k => picked.some(s => rangeAvailable(all.get(s.id)!, k, latest)));
  const range = pickRange(available, wanted, ['3y', '1y', '5y', '6m', '3m', '1m']);

  const { lines, base, outside } = useMemo(() => {
    const cut = picked.map(s => ({ s, points: range ? sliceRange(all.get(s.id)!, range, latest) : [] }));
    // 既定の基準時点は、表示期間の中で全系列の値がそろう最初の日
    const firsts = cut.map(c => c.points.find(p => p.value !== null)?.start).filter(x => x !== undefined).sort();
    const start = firsts.at(-1) ?? '';
    const base = baseInput ? `${baseInput}-01` : start;
    const out: SeriesInfo[] = [];
    const lines = cut.map(({ s, points }) => {
      if (useRaw) { if (!points.some(p => p.value !== null)) out.push(s); return { id: s.id, label: label(s), frequency: s.frequency, points }; }
      const based = base ? rebase(all.get(s.id)!, base, s.frequency) : null;
      const shown = based && range ? sliceRange(based, range, latest) : [];
      if (!shown.some(p => p.value !== null)) out.push(s);
      return { id: s.id, label: label(s), frequency: s.frequency, points: shown };
    });
    return { lines, base, outside: out };
  }, [picked, all, range, latest, baseInput, useRaw]);

  const words = text.normalize('NFKC').toLowerCase().split(/\s+/).filter(Boolean);
  const hits = words.length ? catalog.series.filter(s => !ids.includes(s.id) && words.every(w => `${label(s)} ${s.unit}`.normalize('NFKC').toLowerCase().includes(w))).slice(0, 12) : [];
  const ready = picked.every(s => files.has(s.id));
  const exportCsv = () => downloadCsv('mci_compare.csv', picked.flatMap(s => csvRows(s, catalog.sources.find(x => x.id === s.sourceId)!, files.get(s.id)!)));

  return (
    <>
      <div className="title"><h1>比較</h1>
        {ids.length > 0 && <div className="actions"><button type="button" onClick={onClear}>すべて外す</button><button type="button" disabled={!ready} onClick={exportCsv}>CSV出力</button></div>}
      </div>
      <div className="add">
        <input type="search" aria-label="比較する指標を検索" disabled={ids.length >= MAX_COMPARE} value={text} onChange={e => setText(e.target.value)}
          placeholder={ids.length >= MAX_COMPARE ? `比較は${MAX_COMPARE}件までです` : '指標名や国名で検索して追加'} />
        {words.length > 0 && ids.length < MAX_COMPARE && <ul>{hits.length ? hits.map(s => (
          <li key={s.id}><button type="button" onClick={() => { onToggle(s.id); setText(''); }}>{label(s)} <small>{s.unit}・{FREQUENCY[s.frequency]}</small></button></li>)) : <li className="muted">該当なし</li>}</ul>}
      </div>
      {!ids.length && <p className="notice">比較する指標を追加してください（{MAX_COMPARE}件まで）</p>}
      {error && <p className="notice error">データを読み込めませんでした（{error}）</p>}
      {ids.length > 0 && (
        <section>
          <div className="controls">
            <RangeButtons available={available} value={range} onChange={setWanted} />
            <div className="ranges" role="group" aria-label="表示方法">
              <button type="button" aria-pressed={!useRaw} onClick={() => setRaw(false)}>指数（基準=100）</button>
              <button type="button" aria-pressed={useRaw} disabled={!rawOk} title={rawOk ? undefined : '通貨・単位・定義が同じ系列だけで選べます'} onClick={() => setRaw(true)}>金額のまま</button>
            </div>
            {!useRaw && <label>基準時点 <input type="month" value={baseInput || base.slice(0, 7)} max={latest.slice(0, 7)} onChange={e => setBase(e.target.value)} /></label>}
            {baseInput && !useRaw && <button type="button" className="link" onClick={() => setBase('')}>自動に戻す</button>}
          </div>
          {!rawOk && picked.length > 1 && <p className="muted small">通貨・単位・統計定義が異なるため、指数で比較しています。水準の高低は比較できません。</p>}
          <ul className="legend">{picked.map((s, i) => (
            <li key={s.id}><i style={{ background: COLORS[i] }} /><a href={`#/series/${encodeURIComponent(s.id)}`}>{label(s)}</a>
              <small>{formatValue(s.latest.value)} {s.unit}・{formatPeriod(s.latest.start, s.frequency)}</small>
              {ready && outside.includes(s) && <em>{useRaw ? 'この期間のデータなし' : '基準時点のデータなし'}</em>}
              <button type="button" className="x" aria-label={`${label(s)}を外す`} onClick={() => onToggle(s.id)}>×</button></li>))}</ul>
          {ready && <Chart lines={lines} unit={useRaw ? picked[0]!.unit : `${base.slice(0, 7).replace('-', '/')} = 100`} baseline={useRaw ? undefined : 100} />}
        </section>
      )}
    </>
  );
}
