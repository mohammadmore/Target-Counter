import { describe, expect, it } from 'vitest';
import { addDays, fromJalali, isDay, jalaliMonthLength, toJalali } from './calendar';
import { paceOf } from '../goal/pace';
import { toCsv } from './csv';

describe('calendar', () => {
  it('knows real days from impossible ones', () => {
    expect(isDay('2024-02-29')).toBe(true);
    for (const bad of ['2025-02-29', '2025-13-01', '25-1-1', '', null]) expect(isDay(bad)).toBe(false);
  });

  it('converts well-known Solar Hijri dates', () => {
    expect(fromJalali({ y: 1403, m: 1, d: 1 })).toBe('2024-03-20');
    expect(fromJalali({ y: 1404, m: 1, d: 1 })).toBe('2025-03-21');
    expect(toJalali('2026-12-31')).toEqual({ y: 1405, m: 10, d: 10 });
    expect(jalaliMonthLength(1403, 12)).toBe(30);
    expect(jalaliMonthLength(1404, 12)).toBe(29);
  });

  it('round-trips every day of ten years', () => {
    for (let day = '2020-01-01'; day < '2030-01-01'; day = addDays(day, 1)) {
      expect(fromJalali(toJalali(day))).toBe(day);
    }
  });
});

describe('paceOf', () => {
  const plan = { start: '2026-01-01', end: '2026-01-10' };
  it('compares with a straight line to the deadline', () => {
    expect(paceOf(plan, 500, 1000, '2026-01-06')).toMatchObject({ status: 'onTrack', expected: 500, daysLeft: 4, perDay: 100 });
    expect(paceOf(plan, 700, 1000, '2026-01-06')?.status).toBe('ahead');
    expect(paceOf(plan, 100, 1000, '2026-01-06')?.status).toBe('behind');
  });
  it('handles before, after, done and missing days', () => {
    expect(paceOf(plan, 0, 1000, '2025-12-30')).toMatchObject({ status: 'waiting', daysToStart: 2, perDay: 100 });
    expect(paceOf(plan, 900, 1000, '2026-01-11')?.status).toBe('ended');
    expect(paceOf(plan, 1200, 1000, '2026-01-05')?.status).toBe('done');
    expect(paceOf({ start: '', end: '2026-01-10' }, 0, 1000, '2026-01-10')).toMatchObject({ status: 'unknown', perDay: 1000 });
    expect(paceOf({ start: '', end: '' }, 0, 1000, '2026-01-10')).toBeNull();
  });
});

describe('toCsv', () => {
  it('quotes, and never lets a note become a formula', () => {
    expect(toCsv([['a,b', 'say "hi"', -5, null], ['=1+1', '-2', 'متن', 0]])).toBe('\uFEFF"a,b","say ""hi""",-5,\r\n\'=1+1,\'-2,متن,0\r\n');
  });
});
