import type { GoalSummary } from '../lib/api';
import { isDay, localDay } from '../lib/calendar';
import { formatNumber, formatPercent } from '../lib/format';
import { paceOf } from '../goal/pace';
import { timeAgo } from '../page/chrome';

/** Highlight goals whose score hasn't been updated for this long. */
const STALE_AFTER_DAYS = 7;

export const goalName = (g: GoalSummary) => g.name ?? (g.slug === 'kiyan' ? 'سفیر مروارید کیان‌تیم' : g.slug);
export const progressOf = (g: GoalSummary) => (g.target > 0 ? g.score / g.target : 0);

export function scheduleOf(g: GoalSummary) {
  const s = (g.schedule ?? {}) as { start?: unknown; end?: unknown };
  return { start: isDay(s.start) ? s.start : '', end: isDay(s.end) ? s.end : '' };
}

const PACE_NOTES: Partial<Record<string, string>> = { behind: 'عقب‌تر از برنامه', ahead: 'جلوتر از برنامه', onTrack: 'طبق برنامه', ended: 'مهلت تمام شده', done: 'به هدف رسید' };

/** Bar, numbers, last update and deadline of one goal card. */
export default function GoalProgress({ goal }: { goal: GoalSummary }) {
  const ratio = progressOf(goal);
  const pace = paceOf(scheduleOf(goal), goal.score, goal.target, localDay());
  const stale = goal.published && !goal.archived && ratio < 1 && Date.now() / 1000 - goal.scoreUpdatedAt > STALE_AFTER_DAYS * 86_400;
  return (
    <>
      <div className="h-2 rounded-full bg-st-fill/10 overflow-hidden">
        <div className="h-full aurora-gradient rounded-full" style={{ width: `${Math.min(1, ratio) * 100}%` }} />
      </div>
      <div className="flex flex-wrap justify-between gap-x-3 gap-y-1 text-xs text-st-muted">
        <span dir="ltr">
          {formatNumber(goal.score, 'fa')} / {formatNumber(goal.target, 'fa')} · <b className="text-st-fg">{formatPercent(ratio * 100, 'fa')}%</b>
        </span>
        <span className={stale ? 'text-st-warn' : ''} title={stale ? 'مدتی است امتیازی ثبت نشده؛ عدد صفحه ممکن است قدیمی باشد' : undefined}>
          {stale && '⚠ '}آخرین ثبت: {timeAgo(goal.scoreUpdatedAt, 'fa')}
        </span>
        {pace && (
          <span className={pace.status === 'behind' || pace.status === 'ended' ? 'text-st-warn' : ''}>
            {pace.daysLeft >= 0 && `${formatNumber(pace.daysLeft, 'fa')} روز مانده`}
            {pace.daysLeft >= 0 && PACE_NOTES[pace.status] && ' · '}
            {PACE_NOTES[pace.status]}
          </span>
        )}
      </div>
    </>
  );
}
