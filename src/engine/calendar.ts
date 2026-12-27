import { isValidIsoDate, type IsoDate, type IsoWeekday } from '@/types';

const MS_PER_DAY = 86_400_000;

export const MONTH_NAMES_ES: readonly string[] = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
] as const;

const MONTH_SHORT_ES: readonly string[] = [
  'ene',
  'feb',
  'mar',
  'abr',
  'may',
  'jun',
  'jul',
  'ago',
  'sep',
  'oct',
  'nov',
  'dic',
] as const;

export const WEEKDAY_NAMES_ES: readonly string[] = [
  'lunes',
  'martes',
  'miércoles',
  'jueves',
  'viernes',
  'sábado',
  'domingo',
] as const;

export interface ParsedIsoDate {
  year: number;
  month: number;
  day: number;
}

export interface FormatDateOptions {
  includeWeekday?: boolean;
  includeYear?: boolean;
  shortMonth?: boolean;
}

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function formatIsoDate(year: number, month: number, day: number): IsoDate {
  const yyyy = String(year).padStart(4, '0');
  const mm = String(month).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}` as IsoDate;
}

export function parseIsoDate(date: IsoDate): ParsedIsoDate {
  if (!isValidIsoDate(date)) {
    throw new RangeError(`Invalid ISO date: "${date}"`);
  }
  const year = Number(date.slice(0, 4));
  const month = Number(date.slice(5, 7));
  const day = Number(date.slice(8, 10));
  return { year, month, day };
}

function toUtcMs(date: IsoDate): number {
  const { year, month, day } = parseIsoDate(date);
  return Date.UTC(year, month - 1, day);
}

export function getIsoWeekday(date: IsoDate): IsoWeekday {
  const utcDay = new Date(toUtcMs(date)).getUTCDay();
  return (utcDay === 0 ? 7 : utcDay) as IsoWeekday;
}

export function addDays(date: IsoDate, deltaDays: number): IsoDate {
  const next = new Date(toUtcMs(date) + deltaDays * MS_PER_DAY);
  return formatIsoDate(next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate());
}

export function diffDays(from: IsoDate, to: IsoDate): number {
  return Math.round((toUtcMs(to) - toUtcMs(from)) / MS_PER_DAY);
}

export function getYearDays(year: number): IsoDate[] {
  const totalDays = isLeapYear(year) ? 366 : 365;
  const start = formatIsoDate(year, 1, 1);
  const days: IsoDate[] = new Array<IsoDate>(totalDays);
  const startMs = toUtcMs(start);
  for (let i = 0; i < totalDays; i += 1) {
    const current = new Date(startMs + i * MS_PER_DAY);
    days[i] = formatIsoDate(
      current.getUTCFullYear(),
      current.getUTCMonth() + 1,
      current.getUTCDate(),
    );
  }
  return days;
}

export function formatDateEsCL(date: IsoDate, options: FormatDateOptions = {}): string {
  const { year, month, day } = parseIsoDate(date);
  const { includeWeekday = false, includeYear = false, shortMonth = false } = options;

  const weekdayPrefix = includeWeekday ? `${WEEKDAY_NAMES_ES[getIsoWeekday(date) - 1]} ` : '';

  if (shortMonth) {
    const monthShort = MONTH_SHORT_ES[month - 1];
    const yearSuffix = includeYear ? ` ${year}` : '';
    return `${weekdayPrefix}${day} ${monthShort}${yearSuffix}`;
  }

  const monthName = MONTH_NAMES_ES[month - 1].toLowerCase();
  const yearSuffix = includeYear ? ` de ${year}` : '';
  return `${weekdayPrefix}${day} de ${monthName}${yearSuffix}`;
}
