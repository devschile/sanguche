import { describe, expect, it } from 'vitest';
import {
  MONTH_NAMES_ES,
  WEEKDAY_NAMES_ES,
  addDays,
  diffDays,
  formatDateEsCL,
  formatIsoDate,
  getIsoWeekday,
  getYearDays,
  isLeapYear,
  parseIsoDate,
} from '@/engine';
import type { IsoDate } from '@/types';

describe('calendar engine utilities', () => {
  it('identifies leap years accurately including century rules', () => {
    expect(isLeapYear(2027)).toBe(false);
    expect(isLeapYear(2028)).toBe(true);
    expect(isLeapYear(2000)).toBe(true);
    expect(isLeapYear(1900)).toBe(false);
  });

  it('generates exact year days for non-leap 2027 (365) and leap 2028 (366)', () => {
    const days2027 = getYearDays(2027);
    const days2028 = getYearDays(2028);

    expect(days2027).toHaveLength(365);
    expect(days2027[0]).toBe('2027-01-01');
    expect(days2027[days2027.length - 1]).toBe('2027-12-31');
    expect(days2027).not.toContain('2027-02-29');

    expect(days2028).toHaveLength(366);
    expect(days2028[0]).toBe('2028-01-01');
    expect(days2028[days2028.length - 1]).toBe('2028-12-31');
    expect(days2028).toContain('2028-02-29');
  });

  it('parses and formats ISO dates strictly in UTC', () => {
    expect(parseIsoDate('2028-02-29')).toEqual({ year: 2028, month: 2, day: 29 });
    expect(formatIsoDate(2027, 9, 17)).toBe('2027-09-17');
    expect(() => parseIsoDate('2027-02-29' as IsoDate)).toThrow(RangeError);
    expect(() => parseIsoDate('not-a-date' as IsoDate)).toThrow(RangeError);
  });

  it('computes ISO weekdays (1=Mon .. 7=Sun) accurately', () => {
    expect(getIsoWeekday('2027-01-01')).toBe(5); // Friday
    expect(getIsoWeekday('2027-09-17')).toBe(5); // Friday
    expect(getIsoWeekday('2027-09-18')).toBe(6); // Saturday
    expect(getIsoWeekday('2027-09-19')).toBe(7); // Sunday
    expect(getIsoWeekday('2028-02-29')).toBe(2); // Tuesday
    expect(getIsoWeekday('2028-09-18')).toBe(1); // Monday
  });

  it('adds and diffs days cleanly across leap boundaries and year rollovers', () => {
    expect(addDays('2027-12-31', 1)).toBe('2028-01-01');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2028-02-28', 2)).toBe('2028-03-01');
    expect(addDays('2027-01-01', -1)).toBe('2026-12-31');

    expect(diffDays('2027-01-01', '2027-12-31')).toBe(364);
    expect(diffDays('2028-01-01', '2028-12-31')).toBe(365);
    expect(diffDays('2027-09-19', '2027-09-17')).toBe(-2);
  });

  it('formats dates in Chilean Spanish (es-CL) with all options', () => {
    expect(MONTH_NAMES_ES).toHaveLength(12);
    expect(WEEKDAY_NAMES_ES).toHaveLength(7);

    expect(formatDateEsCL('2027-09-17')).toBe('17 de septiembre');
    expect(formatDateEsCL('2027-09-17', { includeWeekday: true })).toBe('viernes 17 de septiembre');
    expect(formatDateEsCL('2027-09-17', { includeYear: true })).toBe('17 de septiembre de 2027');
    expect(formatDateEsCL('2027-09-17', { includeWeekday: true, includeYear: true })).toBe(
      'viernes 17 de septiembre de 2027',
    );
    expect(formatDateEsCL('2027-09-17', { shortMonth: true })).toBe('17 sep');
    expect(
      formatDateEsCL('2027-09-17', { includeWeekday: true, includeYear: true, shortMonth: true }),
    ).toBe('viernes 17 sep 2027');
  });
});
