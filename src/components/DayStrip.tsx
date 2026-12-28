'use client';

import type { CSSProperties, ReactNode } from 'react';
import { addDays, formatDateEsCL, getIsoWeekday, parseIsoDate } from '@/engine';
import type { IsoDate, ResolvedDay } from '@/types';

export interface DayStripProps {
  size: 'sm' | 'lg';
  startDate: IsoDate;
  endDate: IsoDate;
  ptoDates: readonly IsoDate[];
  daysByDate: ReadonlyMap<IsoDate, ResolvedDay>;
  label?: string;
  maxTiles?: number;
}

const WEEKDAY_SHORT_ES = ['L', 'M', 'Mi', 'J', 'V', 'S', 'D'] as const;
const MAX_TILES_SM = 14;
const MAX_TILES_LG = 18;

interface TileVisual {
  style: CSSProperties;
  tag: string;
  description: string;
}

function getTileVisual(day: ResolvedDay | undefined, isRequested: boolean): TileVisual {
  if (isRequested) {
    return {
      style: {
        backgroundColor: 'var(--accent)',
        borderColor: 'var(--accent)',
        color: 'var(--color-accent-text)',
      },
      tag: 'Pedir',
      description: 'día pedido',
    };
  }

  switch (day?.category) {
    case 'holiday-irrenunciable':
      return {
        style: {
          backgroundColor: 'var(--color-status-warning-background)',
          borderColor: 'var(--color-status-warning)',
          color: 'var(--color-status-warning)',
        },
        tag: 'Irren.',
        description: day.holiday ? `feriado irrenunciable: ${day.holiday.name}` : 'irrenunciable',
      };
    case 'holiday-national':
      return {
        style: {
          backgroundColor: 'var(--color-status-positive-background)',
          borderColor: 'var(--color-status-positive)',
          color: 'var(--color-status-positive)',
        },
        tag: 'Feriado',
        description: day.holiday ? `feriado nacional: ${day.holiday.name}` : 'feriado nacional',
      };
    case 'holiday-regional':
    case 'holiday-bank':
      return {
        style: {
          backgroundColor: 'color-mix(in srgb, var(--accent) 18%, transparent)',
          borderColor: 'var(--accent)',
          color: 'var(--accent)',
        },
        tag: 'Feriado',
        description: day.holiday ? `feriado: ${day.holiday.name}` : 'feriado',
      };
    case 'company-off':
      return {
        style: {
          backgroundColor: 'var(--color-status-positive-background)',
          borderColor: 'var(--border-hover)',
          color: 'var(--text)',
        },
        tag: 'Libre',
        description: day.lockedEntry?.label ?? 'día libre de empresa',
      };
    case 'remote-off':
      return {
        style: {
          backgroundColor: 'var(--surface-hover)',
          borderColor: 'var(--border-hover)',
          color: 'var(--accent)',
        },
        tag: 'Remoto',
        description: day.remoteHoliday
          ? `feriado remoto: ${day.remoteHoliday.name}`
          : 'feriado remoto',
      };
    default:
      return {
        style: {
          backgroundColor: 'color-mix(in srgb, var(--surface) 45%, transparent)',
          borderColor: 'var(--border)',
          color: 'var(--text-muted)',
        },
        tag: '',
        description: 'descanso',
      };
  }
}

function collectDatesInRange(startDate: IsoDate, endDate: IsoDate, limit: number): IsoDate[] {
  const dates: IsoDate[] = [];
  let cursor = startDate;
  while (cursor <= endDate && dates.length < limit) {
    dates.push(cursor);
    cursor = addDays(cursor, 1);
  }
  return dates;
}

export function DayStrip({
  size,
  startDate,
  endDate,
  ptoDates,
  daysByDate,
  label = 'Secuencia de días del descanso',
  maxTiles: maxTilesOverride,
}: DayStripProps): ReactNode {
  const maxTiles = maxTilesOverride ?? (size === 'lg' ? MAX_TILES_LG : MAX_TILES_SM);
  const ptoSet = new Set<IsoDate>(ptoDates);
  const allDates = collectDatesInRange(startDate, endDate, maxTiles + 1);
  const truncated = allDates.length > maxTiles;
  const visibleDates = truncated ? allDates.slice(0, maxTiles) : allDates;

  const isLarge = size === 'lg';

  return (
    <ul
      aria-label={label}
      className={
        isLarge
          ? 'flex items-stretch gap-1.5 overflow-x-auto pb-1'
          : 'flex flex-wrap items-center gap-1'
      }
    >
      {visibleDates.map((isoDate) => {
        const { day: dayNumber } = parseIsoDate(isoDate);
        const weekdayLabel = WEEKDAY_SHORT_ES[getIsoWeekday(isoDate) - 1];
        const dayRecord = daysByDate.get(isoDate);
        const visual = getTileVisual(dayRecord, ptoSet.has(isoDate));
        const accessibleText = `${formatDateEsCL(isoDate, { includeWeekday: true })}: ${visual.description}`;

        return (
          <li
            key={isoDate}
            aria-label={accessibleText}
            title={accessibleText}
            className={
              isLarge
                ? 'flex min-w-[52px] shrink-0 flex-col items-center justify-center rounded-md border px-2 py-2.5 text-center'
                : 'flex min-w-[26px] flex-col items-center justify-center rounded-md border px-1 py-1 text-center'
            }
            style={visual.style}
          >
            <span
              className={
                isLarge
                  ? 'text-[11px] leading-none font-semibold opacity-80'
                  : 'text-[9px] leading-none font-semibold opacity-80'
              }
            >
              {weekdayLabel}
            </span>
            <span
              className={
                isLarge
                  ? 'mt-1 font-mono text-base leading-none font-bold tabular-nums'
                  : 'mt-0.5 font-mono text-[11px] leading-none font-bold tabular-nums'
              }
            >
              {dayNumber}
            </span>
            {isLarge ? (
              <span className="mt-1 min-h-[12px] text-[10px] leading-none font-semibold">
                {visual.tag || '\u00a0'}
              </span>
            ) : null}
          </li>
        );
      })}
      {truncated ? (
        <li
          aria-hidden="true"
          className={
            isLarge
              ? 'flex min-w-[40px] shrink-0 items-center justify-center rounded-md border px-2 text-xs font-semibold'
              : 'flex min-w-[24px] items-center justify-center rounded-md border px-1 py-1 text-[10px] font-semibold'
          }
          style={{
            backgroundColor: 'var(--surface)',
            borderColor: 'var(--border)',
            color: 'var(--text-muted)',
          }}
        >
          …
        </li>
      ) : null}
    </ul>
  );
}
