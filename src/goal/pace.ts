import { daysBetween } from '../lib/calendar';

export interface Pace {
  /** Whole days from today to the deadline, today not counted; negative = past. */
  daysLeft: number;
  daysToStart: number;
  /** Where the score should be today on a straight line; null without a start day. */
  expected: number | null;
  status: 'waiting' | 'ahead' | 'onTrack' | 'behind' | 'unknown' | 'done' | 'ended';
  /** Needed per remaining day (today included) to arrive on time. */
  perDay: number;
}

/** Differences up to this share of the target still count as "on track". */
const TOLERANCE = 0.02;

export function paceOf(schedule: { start: string; end: string }, score: number, target: number, today: string): Pace | null {
  const { start, end } = schedule;
  if (!end || (start && start > end)) return null;
  const daysLeft = daysBetween(today, end);
  const daysToStart = start ? Math.max(0, daysBetween(today, start)) : 0;
  const total = start ? daysBetween(start, end) + 1 : 0;
  // Counted to the end of yesterday: today's work is still going on.
  const elapsed = start ? Math.min(total, Math.max(0, daysBetween(start, today))) : 0;
  const expected = start ? Math.round((target * elapsed) / total) : null;
  const remaining = Math.max(0, target - score);
  const perDay = daysLeft >= 0 ? Math.ceil(remaining / (daysLeft + 1 - daysToStart || 1)) : 0;
  const base = { daysLeft, daysToStart, expected, perDay };
  if (remaining === 0) return { ...base, status: 'done' };
  if (daysLeft < 0) return { ...base, status: 'ended' };
  if (daysToStart > 0) return { ...base, status: 'waiting' };
  if (expected === null) return { ...base, status: 'unknown' };
  const diff = score - expected;
  return { ...base, status: Math.abs(diff) <= target * TOLERANCE ? 'onTrack' : diff > 0 ? 'ahead' : 'behind' };
}
