import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { formatPeriod, formatValue, timeTicks } from './format.ts';
import type { Frequency, Point } from './types.ts';

export interface Line { id: string; label: string; frequency: Frequency; points: Point[] }
/** 色の見分けやすさを検証済み。順番を変えない */
export const COLORS = ['#2f66b5', '#c2570c', '#2a9d8f', '#8b5fbf', '#b8860b'];

const time = (d: string) => Date.parse(d);

function niceScale(min: number, max: number, count = 5) {
  if (min === max) { const pad = Math.abs(min) * 0.05 || 1; min -= pad; max += pad; }
  const raw = (max - min) / count, mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => s >= raw)!;
  const lo = Math.floor(min / step) * step, hi = Math.ceil(max / step) * step;
  return { lo, hi, ticks: Array.from({ length: Math.round((hi - lo) / step) + 1 }, (_, i) => Number((lo + i * step).toPrecision(12))) };
}

export function Chart({ lines, unit, baseline }: { lines: Line[]; unit: string; baseline?: number }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(800);
  const [hover, setHover] = useState<string | null>(null);
  const empty = !lines.some(l => l.points.some(p => p.value !== null));
  // 描画前に幅を測る。「データなし」から切り替わると要素が変わるため、測り直す
  useLayoutEffect(() => {
    const measure = () => setWidth(Math.max(240, box.current!.clientWidth));
    measure();
    const o = new ResizeObserver(measure);
    o.observe(box.current!);
    return () => o.disconnect();
  }, [empty]);

  const valued = lines.flatMap(l => l.points.filter(p => p.value !== null));
  const dates = [...new Set(valued.map(p => p.start))].sort();
  useEffect(() => setHover(null), [lines]);
  if (empty) return <div ref={box} className="empty">この期間のデータはありません</div>;

  const small = width < 520;
  const H = small ? 260 : 340, L = small ? 52 : 64, R = 16, T = 14, B = 28;
  const from = dates[0]!, to = dates.at(-1)!;
  const values = valued.map(p => p.value!).concat(baseline ?? []);
  const { lo, hi, ticks } = niceScale(Math.min(...values), Math.max(...values));
  const span = time(to) - time(from) || 1;
  const x = (d: string) => L + ((time(d) - time(from)) / span) * (width - L - R);
  const y = (v: number) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);

  /** 欠測では線をつながない */
  const segments = (points: Point[]) => {
    const out: Point[][] = [[]];
    for (const p of points) if (p.value === null) out.push([]); else out.at(-1)!.push(p);
    return out.filter(s => s.length);
  };
  const nearest = (clientX: number) => {
    const px = clientX - box.current!.getBoundingClientRect().left;
    return dates.reduce((a, b) => (Math.abs(x(b) - px) < Math.abs(x(a) - px) ? b : a));
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') return setHover(null);
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const i = hover ? dates.indexOf(hover) + step : dates.length - 1;
    setHover(dates[Math.max(0, Math.min(dates.length - 1, i))]!);
  };
  /** 頻度が違う系列は、その日以前で最も新しい値を期間つきで示す */
  const readout = hover ? lines.map((l, i) => ({ l, i, p: l.points.filter(p => p.start <= hover).at(-1) })) : [];
  const left = hover ? x(hover) : 0;

  return (
    <div ref={box} className="chart" tabIndex={0} role="group" aria-label="時系列グラフ。左右の矢印キーで値を確認できます"
      onKeyDown={onKey} onPointerMove={e => setHover(nearest(e.clientX))} onPointerDown={e => setHover(nearest(e.clientX))}
      onPointerLeave={() => setHover(null)} onBlur={() => setHover(null)}>
      <div className="axis-unit">{unit}</div>
      <svg width={width} height={H} aria-hidden="true">
        {ticks.map(t => (
          <g key={t}>
            <line x1={L} x2={width - R} y1={y(t)} y2={y(t)} className={t === baseline ? 'base' : 'grid'} />
            <text x={L - 8} y={y(t) + 4} textAnchor="end">{formatValue(t)}</text>
          </g>
        ))}
        {baseline !== undefined && !ticks.includes(baseline) && <line x1={L} x2={width - R} y1={y(baseline)} y2={y(baseline)} className="base" />}
        {timeTicks(from, to, small ? 4 : 8).map(t => (
          <text key={t.date} x={Math.max(L + 12, Math.min(width - R - 14, x(t.date)))} y={H - 8} textAnchor="middle">{t.label}</text>
        ))}
        {hover && <line x1={left} x2={left} y1={T} y2={H - B} className="cross" />}
        {lines.map((l, i) => (
          <g key={l.id} stroke={COLORS[i]} fill="none">
            {segments(l.points).map(s => s.length === 1
              ? <circle key={s[0]!.start} cx={x(s[0]!.start)} cy={y(s[0]!.value!)} r={4} fill={COLORS[i]} />
              : <path key={s[0]!.start} strokeWidth={2} strokeLinejoin="round" d={s.map((p, k) => `${k ? 'L' : 'M'}${x(p.start).toFixed(1)},${y(p.value!).toFixed(1)}`).join('')} />)}
            {l.points.filter(p => p.value !== null).length <= 14 && l.points.map(p => p.value !== null && (
              <circle key={p.start} cx={x(p.start)} cy={y(p.value)} r={4} strokeWidth={2} fill={p.status === 'provisional' ? '#fff' : COLORS[i]} />))}
          </g>
        ))}
        {readout.map(({ i, p }) => p?.value != null && <circle key={i} cx={x(p.start)} cy={y(p.value)} r={5} fill={COLORS[i]} stroke="#fff" strokeWidth={2} />)}
      </svg>
      {hover && (
        <div className="tip" style={left > width / 2 ? { right: width - left + 12 } : { left: left + 12 }}>
          {readout.map(({ l, i, p }) => (
            <div key={l.id}>
              <i style={{ background: COLORS[i] }} />
              <b>{p ? (p.value === null ? '欠測' : formatValue(p.value)) : '-'}</b>
              <span>{p && formatPeriod(p.start, l.frequency)}{p?.status === 'provisional' && '（速報・暫定）'}{lines.length > 1 && ` ${l.label}`}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function Spark({ values, width: W = 96, height: H = 28 }: { values: (number | null)[]; width?: number; height?: number }) {
  const v = values.filter(x => x !== null);
  if (v.length < 2) return <span className="muted">-</span>;
  const lo = Math.min(...v), hi = Math.max(...v);
  const pt = (x: number, i: number) => `${(3 + (i / (values.length - 1)) * (W - 6)).toFixed(1)},${(3 + (1 - (hi === lo ? 0.5 : (x - lo) / (hi - lo))) * (H - 6)).toFixed(1)}`;
  let pen = 'M';
  const d = values.map((x, i) => { if (x === null) { pen = 'M'; return ''; } const s = pen + pt(x, i); pen = 'L'; return s; }).join('');
  const [cx, cy] = pt(values.at(-1)!, values.length - 1).split(',');
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="spark" aria-hidden="true">
      <path d={d} /><circle cx={cx} cy={cy} r={2.5} />
    </svg>
  );
}
