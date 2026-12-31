import { localeOf, type Lang } from './format';

/** Days are plain "YYYY-MM-DD" strings (Gregorian) so time zones can't shift them. */
const DAY_MS = 86_400_000;

export function isDay(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

/** Midnight UTC of a day; only for counting and formatting days. */
export const dayMs = (day: string) => Date.parse(`${day}T00:00:00Z`);
export const addDays = (day: string, n: number) => new Date(dayMs(day) + n * DAY_MS).toISOString().slice(0, 10);
export const daysBetween = (from: string, to: string) => Math.round((dayMs(to) - dayMs(from)) / DAY_MS);

/** The visitor's local calendar day. */
export function localDay(date = new Date()) {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** "۲۰ دی ۱۴۰۵" / "Jan 10, 2027" — Persian pages use the Solar Hijri calendar. */
export const formatDay = (day: string, lang: Lang, options: Intl.DateTimeFormatOptions = { dateStyle: 'medium' }) =>
  new Intl.DateTimeFormat(localeOf(lang), { ...options, timeZone: 'UTC' }).format(dayMs(day));

export interface JalaliDay {
  y: number;
  m: number;
  d: number;
}

const jalaliParts = new Intl.DateTimeFormat('en-US-u-ca-persian-nu-latn', { year: 'numeric', month: 'numeric', day: 'numeric', timeZone: 'UTC' });

export function toJalali(day: string): JalaliDay {
  const parts = Object.fromEntries(jalaliParts.formatToParts(dayMs(day)).map((p) => [p.type, parseInt(p.value, 10)]));
  return { y: parts.year, m: parts.month, d: parts.day };
}

export function fromJalali({ y, m, d }: JalaliDay): string {
  const dayOfYear = (m <= 7 ? (m - 1) * 31 : 186 + (m - 7) * 30) + d - 1;
  const guess = addDays(`${y + 621}-03-21`, dayOfYear);
  // The year starts between March 19 and 22: step to the exact day.
  for (const shift of [0, -1, 1, -2, 2]) {
    const day = addDays(guess, shift);
    const j = toJalali(day);
    if (j.y === y && j.m === m && j.d === d) return day;
  }
  return guess; // 30 Esfand of a common year = 1 Farvardin
}

export function jalaliMonthLength(y: number, m: number) {
  if (m <= 6) return 31;
  if (m <= 11) return 30;
  return daysBetween(fromJalali({ y, m: 12, d: 1 }), fromJalali({ y: y + 1, m: 1, d: 1 }));
}

export const JALALI_MONTHS = ['فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور', 'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند'];
