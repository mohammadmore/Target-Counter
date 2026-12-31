import { CalendarClock, TrendingDown, TrendingUp } from 'lucide-react';
import { paceOf } from '../goal/pace';
import type { GoalConfig, Lang } from '../goal/types';
import { formatDay, localDay } from '../lib/calendar';
import { fillTemplate, formatNumber } from '../lib/format';
import { CHROME } from './chrome';

/** Days left, and whether the score is ahead of or behind an even pace. */
export default function PaceCard({ schedule, score, target, lang }: { schedule: GoalConfig['schedule']; score: number; target: number; lang: Lang }) {
  const pace = paceOf(schedule, score, target, localDay());
  if (!pace) return null;
  const t = CHROME[lang];
  const n = (value: number) => ({ n: formatNumber(value, lang) });
  const date = { date: formatDay(schedule.end, lang) };
  const headline =
    pace.daysLeft < 0
      ? fillTemplate(t.ended, date)
      : pace.daysToStart > 0
        ? fillTemplate(t.startsIn, n(pace.daysToStart))
        : pace.daysLeft === 0
          ? t.lastDay
          : fillTemplate(t.daysLeft, n(pace.daysLeft));
  const gap = Math.abs(score - (pace.expected ?? score));
  const Icon = pace.status === 'behind' ? TrendingDown : TrendingUp;

  return (
    <div className="goal-card !rounded-[min(var(--radius-goal),16px)] w-full max-w-[420px] px-4 py-3 flex flex-col items-center gap-1 text-[0.85rem]">
      <div className="flex items-center gap-2 font-bold text-text text-[1rem]">
        <CalendarClock size={17} className="text-primary-light" />
        {headline}
      </div>
      {(pace.status === 'ahead' || pace.status === 'behind' || pace.status === 'onTrack') && (
        <div className={`flex items-center gap-1.5 font-bold ${pace.status === 'behind' ? 'text-danger' : 'text-primary-light'}`}>
          <Icon size={15} />
          {fillTemplate(t[pace.status], n(gap))}
        </div>
      )}
      {pace.daysLeft >= 0 && (
        <div className="text-text-muted text-[0.75rem]">
          {fillTemplate(t.deadline, date)}
          {pace.perDay > 0 && pace.status !== 'done' && <> · {fillTemplate(t.perDay, n(pace.perDay))}</>}
        </div>
      )}
    </div>
  );
}
