'use client';

import { useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react';
import { ChBadge } from '@devschile/chucao/react';
import { addDays, formatDateEsCL, MONTH_NAMES_ES } from '@/engine';
import type { DayCategory, IsoDate, ResolvedDay, SupportedYear } from '@/types';

export interface YearCalendarProps {
  year: SupportedYear;
  days: readonly ResolvedDay[];
  blackoutMonths: readonly number[];
  showRemoteLegend: boolean;
  plannedBreakDates?: ReadonlySet<IsoDate>;
  highlightedMonth?: number | null;
  filter?: CalendarFilter;
  onFilterChange?: (next: CalendarFilter) => void;
  onToggleDay: (day: ResolvedDay) => void;
}

export type CalendarFilter = 'all' | 'breaks' | 'holidays';

const WEEKDAY_HEADERS = [
  { short: 'L', full: 'Lunes' },
  { short: 'M', full: 'Martes' },
  { short: 'M', full: 'Miércoles' },
  { short: 'J', full: 'Jueves' },
  { short: 'V', full: 'Viernes' },
  { short: 'S', full: 'Sábado' },
  { short: 'D', full: 'Domingo' },
] as const;

function isToggleableDay(day: ResolvedDay): boolean {
  return day.category === 'workday' || day.category === 'pto-legal' || day.category === 'pto-admin';
}

function getCategoryLabelEs(category: DayCategory): string {
  switch (category) {
    case 'holiday-irrenunciable':
      return 'feriado irrenunciable';
    case 'holiday-national':
      return 'feriado nacional';
    case 'holiday-regional':
      return 'feriado regional';
    case 'holiday-bank':
      return 'feriado bancario';
    case 'pto-legal':
      return 'día pedido (feriado legal)';
    case 'pto-admin':
      return 'día pedido (administrativo)';
    case 'company-off':
      return 'día libre de empresa';
    case 'remote-off':
      return 'feriado remoto del cliente';
    case 'rest':
      return 'fin de semana o descanso';
    case 'workday':
      return 'día hábil';
  }
}

function getDayStyle(day: ResolvedDay): CSSProperties {
  switch (day.category) {
    case 'pto-legal':
      return {
        backgroundColor: 'var(--accent)',
        borderColor: 'var(--accent)',
        color: 'var(--color-accent-text)',
        fontWeight: 700,
      };
    case 'pto-admin':
      return {
        backgroundColor: 'color-mix(in srgb, var(--accent) 72%, var(--color-status-positive))',
        borderColor: 'var(--accent)',
        color: 'var(--color-accent-text)',
        fontWeight: 700,
      };
    case 'holiday-irrenunciable':
      return {
        backgroundColor: 'var(--color-status-warning-background)',
        borderColor: 'var(--color-status-warning)',
        color: 'var(--color-status-warning)',
        fontWeight: 700,
      };
    case 'holiday-national':
      return {
        backgroundColor: 'var(--color-status-positive-background)',
        borderColor: 'var(--color-status-positive)',
        color: 'var(--color-status-positive)',
        fontWeight: 700,
      };
    case 'holiday-regional':
    case 'holiday-bank':
      return {
        backgroundColor: 'color-mix(in srgb, var(--accent) 18%, transparent)',
        borderColor: 'var(--accent)',
        color: 'var(--accent)',
        fontWeight: 700,
      };
    case 'company-off':
      return {
        backgroundColor: 'var(--color-status-positive-background)',
        borderColor: 'var(--border-hover)',
        color: 'var(--text)',
        fontWeight: 600,
      };
    case 'remote-off':
      return {
        backgroundColor: 'var(--surface-hover)',
        borderColor: 'var(--border-hover)',
        color: 'var(--accent)',
        fontWeight: 600,
      };
    case 'rest':
      return {
        backgroundColor: 'color-mix(in srgb, var(--surface) 45%, transparent)',
        borderColor: 'transparent',
        color: 'var(--text-muted)',
      };
    case 'workday':
      return {
        backgroundColor: 'var(--surface)',
        borderColor: day.isRemoteBridgeHint ? 'var(--border-hover)' : 'var(--border)',
        color: 'var(--text)',
      };
  }
}

function getStreakClass(
  day: ResolvedDay,
  plannedBreakDates: ReadonlySet<IsoDate> | undefined,
): string {
  if (!plannedBreakDates || !plannedBreakDates.has(day.date)) {
    return '';
  }

  const prevInStreak = day.weekday > 1 && plannedBreakDates.has(addDays(day.date, -1));
  const nextInStreak = day.weekday < 7 && plannedBreakDates.has(addDays(day.date, 1));

  if (prevInStreak && nextInStreak) {
    return 'ch-streak-mid';
  }
  if (prevInStreak) {
    return 'ch-streak-end';
  }
  if (nextInStreak) {
    return 'ch-streak-start';
  }
  return '';
}

function buildDayAccessibleLabel(day: ResolvedDay, toggleable: boolean): string {
  const parts: string[] = [
    formatDateEsCL(day.date, { includeWeekday: true, includeYear: true }),
    getCategoryLabelEs(day.category),
  ];

  if (day.holiday) {
    parts.push(day.holiday.name);
  }
  if (day.lockedEntry) {
    parts.push(day.lockedEntry.label);
  }
  if (day.remoteHoliday) {
    parts.push(`Feriado remoto: ${day.remoteHoliday.name}`);
  }
  if (day.isHalfDayVispera) {
    parts.push('víspera medio día (0,5)');
  }
  if (day.isBlackout) {
    parts.push('mes bloqueado');
  }
  if (toggleable) {
    parts.push(day.isPto ? 'clic para quitar día pedido' : 'clic para pedir día libre');
  }

  return parts.join(', ');
}

export function YearCalendar({
  year,
  days,
  blackoutMonths,
  showRemoteLegend,
  plannedBreakDates,
  highlightedMonth,
  filter: controlledFilter,
  onFilterChange,
  onToggleDay,
}: YearCalendarProps): ReactNode {
  const [internalFilter, setInternalFilter] = useState<CalendarFilter>('all');
  const filter = controlledFilter ?? internalFilter;

  const setFilter = (next: CalendarFilter): void => {
    if (onFilterChange) {
      onFilterChange(next);
    } else {
      setInternalFilter(next);
    }
  };

  const hasAdminPto = days.some((d) => d.category === 'pto-admin');
  const hasCompanyOff = days.some((d) => d.category === 'company-off');

  const months: ResolvedDay[][] = Array.from({ length: 12 }, () => []);
  for (const day of days) {
    months[day.month - 1].push(day);
  }

  const handleMonthGridKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    day: ResolvedDay,
    monthDays: readonly ResolvedDay[],
  ): void => {
    let targetDate: IsoDate | null = null;
    if (event.key === 'ArrowRight') {
      targetDate = addDays(day.date, 1);
    } else if (event.key === 'ArrowLeft') {
      targetDate = addDays(day.date, -1);
    } else if (event.key === 'ArrowDown') {
      targetDate = addDays(day.date, 7);
    } else if (event.key === 'ArrowUp') {
      targetDate = addDays(day.date, -7);
    } else if (event.key === 'Home') {
      targetDate = monthDays[0]?.date ?? null;
    } else if (event.key === 'End') {
      targetDate = monthDays[monthDays.length - 1]?.date ?? null;
    }

    if (!targetDate || !targetDate.startsWith(`${year}-`)) {
      return;
    }

    const container = event.currentTarget.closest('[data-calendar-root]');
    const nextButton = container?.querySelector<HTMLButtonElement>(
      `button[data-date="${targetDate}"]`,
    );
    if (nextButton) {
      event.preventDefault();
      nextButton.focus();
    }
  };

  const monthEntries = months.map((monthDays, monthIndex) => {
    const monthNumber = monthIndex + 1;
    const monthHolidays = monthDays.filter(
      (d) =>
        d.category === 'holiday-national' ||
        d.category === 'holiday-irrenunciable' ||
        d.category === 'holiday-regional' ||
        d.category === 'holiday-bank' ||
        d.category === 'remote-off',
    );
    const hasPlannedBreak = monthDays.some((d) => plannedBreakDates?.has(d.date) || d.isPto);
    return {
      monthNumber,
      monthName: MONTH_NAMES_ES[monthIndex],
      monthDays,
      monthHolidays,
      hasPlannedBreak,
    };
  });

  const visibleMonths = monthEntries.filter((entry) => {
    if (filter === 'breaks') {
      return entry.hasPlannedBreak;
    }
    if (filter === 'holidays') {
      return entry.monthHolidays.length > 0;
    }
    return true;
  });

  const breakMonthCount = monthEntries.filter((entry) => entry.hasPlannedBreak).length;
  const holidayMonthCount = monthEntries.filter((entry) => entry.monthHolidays.length > 0).length;

  return (
    <section
      aria-labelledby="year-calendar-heading"
      className="flex flex-col gap-4"
      data-calendar-root="true"
    >
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 id="year-calendar-heading" className="text-xl font-bold sm:text-2xl">
              Calendario interactivo {year}
            </h2>
            <p className="mt-0.5 text-xs sm:text-sm" style={{ color: 'var(--text-muted)' }}>
              Haz clic en cualquier día hábil para pedir o quitar vacaciones manualmente.
            </p>
          </div>

          <div
            className="flex flex-wrap items-center gap-1.5"
            role="group"
            aria-label="Filtrar meses del calendario"
          >
            <button
              type="button"
              className="ch-preset-chip"
              aria-pressed={filter === 'all'}
              onClick={() => setFilter('all')}
            >
              Todos (12)
            </button>
            <button
              type="button"
              className="ch-preset-chip"
              aria-pressed={filter === 'breaks'}
              onClick={() => setFilter('breaks')}
            >
              Con descansos ({breakMonthCount})
            </button>
            <button
              type="button"
              className="ch-preset-chip"
              aria-pressed={filter === 'holidays'}
              onClick={() => setFilter('holidays')}
            >
              Con feriados ({holidayMonthCount})
            </button>
          </div>
        </div>

        <ul
          aria-label="Leyenda del calendario"
          className="ch-panel flex flex-wrap items-center gap-x-4 gap-y-2 px-3 py-2.5 text-xs"
          style={{ color: 'var(--text-muted)' }}
        >
          <li className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="inline-block h-3 w-3 rounded-sm border"
              style={{
                backgroundColor: 'var(--color-status-positive-background)',
                borderColor: 'var(--color-status-positive)',
              }}
            />
            <span>Feriado nacional</span>
          </li>
          <li className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="inline-block h-3 w-3 rounded-sm border"
              style={{
                backgroundColor: 'var(--color-status-warning-background)',
                borderColor: 'var(--color-status-warning)',
              }}
            />
            <span>Irrenunciable</span>
          </li>
          <li className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="inline-block h-3 w-3 rounded-sm border"
              style={{
                backgroundColor: 'color-mix(in srgb, var(--accent) 18%, transparent)',
                borderColor: 'var(--accent)',
              }}
            />
            <span>Regional / Bancario</span>
          </li>
          <li className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="inline-block h-3 w-3 rounded-sm border"
              style={{
                backgroundColor: 'var(--accent)',
                borderColor: 'var(--accent)',
              }}
            />
            <span>Día pedido</span>
          </li>
          <li className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="inline-block h-3 w-3 rounded-sm border"
              style={{
                backgroundColor: 'color-mix(in srgb, var(--surface) 45%, transparent)',
                borderColor: 'var(--border)',
              }}
            />
            <span>Fin de semana / descanso</span>
          </li>
          {hasAdminPto ? (
            <li className="inline-flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="inline-block h-3 w-3 rounded-sm border"
                style={{
                  backgroundColor:
                    'color-mix(in srgb, var(--accent) 72%, var(--color-status-positive))',
                  borderColor: 'var(--accent)',
                }}
              />
              <span>Día administrativo</span>
            </li>
          ) : null}
          {hasCompanyOff ? (
            <li className="inline-flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="inline-block h-3 w-3 rounded-sm border"
                style={{
                  backgroundColor: 'var(--color-status-positive-background)',
                  borderColor: 'var(--border-hover)',
                }}
              />
              <span>Libre de empresa</span>
            </li>
          ) : null}
          {showRemoteLegend ? (
            <li className="inline-flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="inline-flex h-3 w-3 items-start justify-end rounded-sm border"
                style={{
                  backgroundColor: 'var(--surface-hover)',
                  borderColor: 'var(--border-hover)',
                }}
              >
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{ backgroundColor: 'var(--accent)' }}
                />
              </span>
              <span>Feriado remoto</span>
            </li>
          ) : null}
        </ul>
      </div>

      {visibleMonths.length === 0 ? (
        <div className="ch-panel p-6 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
          No hay meses que coincidan con este filtro. Cambia a &laquo;Todos (12)&raquo; para ver el
          año completo.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {visibleMonths.map(({ monthNumber, monthName, monthDays, monthHolidays }) => {
            const firstWeekday = monthDays[0]?.weekday ?? 1;
            const leadingBlanks = firstWeekday - 1;
            const isBlackout = blackoutMonths.includes(monthNumber);
            const isHighlighted = highlightedMonth === monthNumber;

            return (
              <div
                key={monthNumber}
                id={`calendar-month-${monthNumber}`}
                className={`ch-panel flex h-full flex-col gap-2.5 p-4 transition-shadow ${isHighlighted ? 'ch-month-highlight' : ''}`}
                style={isBlackout ? { opacity: 0.78 } : undefined}
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-base font-bold" style={{ color: 'var(--text)' }}>
                    {monthName}
                  </h3>
                  {isBlackout ? (
                    <ChBadge variant="warning" statusCue={false}>
                      Bloqueado
                    </ChBadge>
                  ) : null}
                </div>

                <div
                  className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {WEEKDAY_HEADERS.map((header, idx) => (
                    <span key={`${monthNumber}-h-${idx}`} title={header.full}>
                      {header.short}
                    </span>
                  ))}
                </div>

                <div
                  className="grid grid-cols-7 gap-1"
                  role="group"
                  aria-label={`${monthName} ${year}`}
                >
                  {Array.from({ length: leadingBlanks }).map((_, blankIdx) => (
                    <span key={`blank-${monthNumber}-${blankIdx}`} aria-hidden="true" />
                  ))}

                  {monthDays.map((day) => {
                    const toggleable = isToggleableDay(day);
                    const ariaLabel = buildDayAccessibleLabel(day, toggleable);
                    const dayStyle = getDayStyle(day);
                    const streakClass = getStreakClass(day, plannedBreakDates);

                    return (
                      <button
                        key={day.date}
                        type="button"
                        data-date={day.date}
                        data-category={day.category}
                        data-toggleable={toggleable ? 'true' : undefined}
                        aria-label={ariaLabel}
                        aria-pressed={toggleable ? day.isPto : undefined}
                        aria-disabled={!toggleable ? 'true' : undefined}
                        title={ariaLabel}
                        onClick={() => {
                          if (toggleable) {
                            onToggleDay(day);
                          }
                        }}
                        onKeyDown={(event) => handleMonthGridKeyDown(event, day, monthDays)}
                        className={`ch-day-btn relative flex h-9 w-full flex-col items-center justify-center rounded-md border text-xs tabular-nums focus-visible:outline-2 focus-visible:outline-offset-2 ${streakClass}`}
                        style={{
                          ...dayStyle,
                          cursor: toggleable ? 'pointer' : 'default',
                          outlineColor: 'var(--accent)',
                        }}
                      >
                        <span>{day.day}</span>
                        {day.isHalfDayVispera ? (
                          <span
                            aria-hidden="true"
                            className="text-[9px] leading-none font-bold opacity-85"
                          >
                            ½
                          </span>
                        ) : null}
                        {day.isRemoteHoliday ? (
                          <span
                            aria-hidden="true"
                            className="absolute top-0.5 right-0.5 h-1.5 w-1.5 rounded-full"
                            style={{
                              backgroundColor: day.isPto
                                ? 'var(--color-accent-text)'
                                : 'var(--accent)',
                            }}
                          />
                        ) : null}
                      </button>
                    );
                  })}
                </div>

                {monthHolidays.length > 0 ? (
                  <ul
                    className="mt-1 flex flex-col gap-1 border-t pt-2 text-[11px]"
                    style={{
                      borderColor: 'var(--border)',
                      color: 'var(--text-muted)',
                    }}
                  >
                    {monthHolidays.map((hDay) => (
                      <li key={hDay.date} className="flex items-baseline gap-1.5 leading-snug">
                        <span className="font-mono font-semibold" style={{ color: 'var(--text)' }}>
                          {hDay.day}
                        </span>
                        <span className="truncate">
                          {hDay.category === 'remote-off'
                            ? `${hDay.remoteHoliday?.name ?? ''} (Remoto)`
                            : `${hDay.holiday?.name ?? ''}${hDay.holiday?.irrenunciable ? ' (Irren.)' : ''}`}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
