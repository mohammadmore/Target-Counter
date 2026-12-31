import { useId, useState } from 'react';
import type { TrendDay } from '../lib/api';
import { dayMs, formatDay } from '../lib/calendar';
import { formatNumber, type Lang } from '../lib/format';
import { formatCompact } from '../viz/common';

const W = 400;
const H = 170;
const PAD = { top: 14, right: 12, bottom: 22, left: 44 };

/** Round axis maximum: 1, 2, 2.5 or 5 × 10ⁿ, in steps of a quarter. */
function niceMax(value: number) {
  const unit = 10 ** Math.floor(Math.log10(Math.max(1, value)));
  return [1, 2, 2.5, 5, 10].map((m) => m * unit).find((m) => m >= value) ?? value;
}

/**
 * Score at the end of each day as one line, in the colours of its surroundings
 * (CSS variables --chart-line, --chart-text, --chart-grid).
 */
export default function TrendChart({ days, target, targetLabel, label, lang }: { days: TrendDay[]; target: number; targetLabel: string; label: string; lang: Lang }) {
  const [active, setActive] = useState<number | null>(null);
  const fill = useId().replace(/[^a-zA-Z0-9]/g, '');
  if (days.length < 2) return null;

  const first = dayMs(days[0].day);
  const span = dayMs(days[days.length - 1].day) - first || 1;
  const peak = Math.max(...days.map((d) => d.score));
  // The target only fits on the scale once the score has come reasonably close.
  const showTarget = peak >= target * 0.4;
  const max = niceMax(showTarget ? Math.max(peak, target) : peak);
  const x = (d: TrendDay) => PAD.left + ((dayMs(d.day) - first) / span) * (W - PAD.left - PAD.right);
  const y = (v: number) => H - PAD.bottom - (v / max) * (H - PAD.top - PAD.bottom);
  const line = days.map((d, i) => `${i ? 'L' : 'M'}${x(d).toFixed(1)} ${y(d.score).toFixed(1)}`).join('');
  const last = days[days.length - 1];
  const shown = active === null ? null : days[active];
  const short: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' };

  const pick = (e: React.PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - box.left) / box.width) * W;
    let best = 0;
    days.forEach((d, i) => {
      if (Math.abs(x(d) - px) < Math.abs(x(days[best]) - px)) best = i;
    });
    setActive(best);
  };
  const onKey = (e: React.KeyboardEvent) => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    setActive((a) => Math.max(0, Math.min(days.length - 1, (a ?? days.length - 1) + step)));
  };

  return (
    <div className="relative" dir="ltr">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full block touch-pan-y outline-none focus-visible:outline-2"
        role="img"
        aria-label={`${label}: ${formatDay(days[0].day, lang)} ${formatNumber(days[0].score, lang)} → ${formatDay(last.day, lang)} ${formatNumber(last.score, lang)}`}
        tabIndex={0}
        onPointerMove={pick}
        onPointerDown={pick}
        onPointerLeave={() => setActive(null)}
        onBlur={() => setActive(null)}
        onKeyDown={onKey}
      >
        <defs>
          <linearGradient id={fill} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="var(--chart-line)" stopOpacity="0.22" />
            <stop offset="1" stopColor="var(--chart-line)" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0, 0.5, 1].map((f) => (
          <g key={f}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(max * f)} y2={y(max * f)} stroke="var(--chart-grid)" strokeWidth="1" />
            <text x={PAD.left - 6} y={y(max * f) + 3.5} textAnchor="end" fontSize="10" fill="var(--chart-text)" style={{ unicodeBidi: 'plaintext' }}>
              {formatCompact(max * f, lang)}
            </text>
          </g>
        ))}
        {showTarget && (
          <g>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(target)} y2={y(target)} stroke="var(--chart-text)" strokeWidth="1" strokeDasharray="4 4" />
            <text x={PAD.left + 4} y={y(target) - 4} fontSize="10" fill="var(--chart-text)" style={{ unicodeBidi: 'plaintext' }}>
              {targetLabel}
            </text>
          </g>
        )}
        <path d={`${line}L${x(last).toFixed(1)} ${y(0)}L${x(days[0]).toFixed(1)} ${y(0)}Z`} fill={`url(#${fill})`} />
        <path d={line} fill="none" stroke="var(--chart-line)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        {shown && <line x1={x(shown)} x2={x(shown)} y1={PAD.top} y2={H - PAD.bottom} stroke="var(--chart-text)" strokeWidth="1" opacity="0.5" />}
        <circle cx={x(shown ?? last)} cy={y((shown ?? last).score)} r="4.5" fill="var(--chart-line)" stroke="var(--chart-surface)" strokeWidth="2" />
        <text x={PAD.left} y={H - 6} fontSize="10" fill="var(--chart-text)" style={{ unicodeBidi: 'plaintext' }}>
          {formatDay(days[0].day, lang, short)}
        </text>
        <text x={W - PAD.right} y={H - 6} textAnchor="end" fontSize="10" fill="var(--chart-text)" style={{ unicodeBidi: 'plaintext' }}>
          {formatDay(last.day, lang, short)}
        </text>
      </svg>
      {shown && (
        <div
          className="absolute top-0 -translate-x-1/2 pointer-events-none whitespace-nowrap rounded-lg px-2 py-1 text-[0.72rem] shadow-lg"
          style={{ left: `clamp(56px, ${(x(shown) / W) * 100}%, calc(100% - 56px))`, background: 'var(--chart-surface)', border: '1px solid var(--chart-grid)', color: 'var(--chart-ink)' }}
        >
          <b>{formatNumber(shown.score, lang)}</b> · <bdi>{formatDay(shown.day, lang, short)}</bdi>
        </div>
      )}
    </div>
  );
}
