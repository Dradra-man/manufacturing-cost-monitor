import { useEffect, useRef, useState } from 'react';
import { formatPeriod, formatTime, FREQUENCY, seriesLabel } from './format.ts';
import type { Change, Frequency, SeriesInfo, SourceInfo } from './types.ts';

/** 上昇は赤、下落は緑。色だけに頼らず矢印も付ける */
export function Delta({ change, frequency }: { change: Change | null; frequency: Frequency }) {
  if (!change) return <span className="muted">-</span>;
  const r = Math.round(change.pct * 10) / 10;
  const cls = r > 0 ? 'up' : r < 0 ? 'down' : 'flat';
  return (
    <span className={cls} title={`${formatPeriod(change.from, frequency)} との比較`}>
      {r > 0 ? '▲' : r < 0 ? '▼' : ''}{r > 0 ? '+' : ''}{r.toFixed(1)}%
    </span>
  );
}

export function Star({ on, onClick, name }: { on: boolean; onClick: () => void; name: string }) {
  return <button type="button" className={`star ${on ? 'on' : ''}`} aria-pressed={on} aria-label={`${name}をお気に入りに登録`} onClick={onClick}>{on ? '★' : '☆'}</button>;
}

export const SourceLink = ({ source, url }: { source: SourceInfo; url: string }) =>
  source.allowLink ? <a href={url} target="_blank" rel="noreferrer">{url}</a> : <span>{url}</span>;

/** 指標を検索して1件選ぶ */
export function Picker({ series, disabled, label, placeholder, onPick }: { series: SeriesInfo[]; disabled?: boolean; label: string; placeholder: string; onPick: (id: string) => void }) {
  const [text, setText] = useState('');
  const fold = (s: string) => s.normalize('NFKC').toLowerCase();
  const words = fold(text).split(/\s+/).filter(Boolean);
  const hits = words.length ? series.filter(s => words.every(w => fold(`${seriesLabel(s)} ${s.unit}`).includes(w))).slice(0, 12) : [];
  return (
    <div className="add">
      <input type="search" aria-label={label} disabled={disabled} value={text} onChange={e => setText(e.target.value)} placeholder={placeholder} />
      {words.length > 0 && !disabled && <ul>{hits.length ? hits.map(s => (
        <li key={s.id}><button type="button" onClick={() => { onPick(s.id); setText(''); }}>{seriesLabel(s)} <small>{s.unit}・{FREQUENCY[s.frequency]}</small></button></li>)) : <li className="muted">該当なし</li>}</ul>}
    </div>
  );
}

export function SourceStatus({ sources, open }: { sources: SourceInfo[]; open: boolean }) {
  const box = useRef<HTMLElement>(null);
  useEffect(() => { if (open) box.current?.scrollIntoView(); }, [open]);
  const failed = sources.filter(s => s.error);
  return (
    <section ref={box} className="anchor">
      <h2>データ取得状況</h2>
      <p className={failed.length ? 'bad' : 'good'}>{failed.length ? `⚠ ${failed.length}件の情報源で取得に失敗。前回のデータを表示しています` : `✓ ${sources.length}件の情報源すべてで取得に成功`}</p>
      <details open={open || failed.length > 0}>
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
