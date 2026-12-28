import { formatPeriod } from './format.ts';
import type { Change, Frequency, SourceInfo } from './types.ts';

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
