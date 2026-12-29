'use client';

import type { ReactNode } from 'react';
import {
  ChBadge,
  ChButton,
  ChCard,
  ChEmptyState,
  ChSegmentedControl,
} from '@devschile/chucao/react';
import {
  formatDateEsCL,
  formatMultiplierEs,
  formatNumberEs,
  MONTH_NAMES_ES,
  parseIsoDate,
} from '@/engine';
import type {
  IsoDate,
  PlannerProfile,
  ResolvedDay,
  SupportedYear,
  VacacionesMaxxingSummary,
} from '@/types';
import { DayStrip } from './DayStrip';
import { DaysNumberInput } from './DaysNumberInput';

export interface VacacionesMaxxingPanelProps {
  year: SupportedYear;
  profile: PlannerProfile;
  summary: VacacionesMaxxingSummary;
  daysByDate: ReadonlyMap<IsoDate, ResolvedDay>;
  onUpdateProfile: (updater: (prev: PlannerProfile) => PlannerProfile) => void;
  onJumpToMonth?: (month: number) => void;
}

function formatDaysShortEs(value: number): string {
  return `${formatNumberEs(value)} ${value === 1 ? 'día hábil' : 'días hábiles'}`;
}

function formatSavedDaysEs(value: number): string {
  return `${formatNumberEs(value)} ${value === 1 ? 'día' : 'días'}`;
}

export function VacacionesMaxxingPanel({
  year,
  profile,
  summary,
  daysByDate,
  onUpdateProfile,
  onJumpToMonth,
}: VacacionesMaxxingPanelProps): ReactNode {
  const canPickFewer = summary.fullBudgetDays > 1;
  const scopeValue = canPickFewer && profile.maxxingDays !== null ? 'custom' : 'all';
  const scopeOptions = [
    { label: `Todos mis días (${summary.fullBudgetDays})`, value: 'all' },
    { label: 'Pedir menos días', value: 'custom' },
  ];

  const savedDays = Math.max(0, summary.fullBudgetDays - summary.effectiveTargetDays);
  const hasManualOverrides = Object.keys(profile.manualOverrides).length > 0;
  const selected = summary.selectedWindow;

  const handleScopeChange = (nextScope: string): void => {
    if (nextScope === 'all') {
      onUpdateProfile((prev) => ({
        ...prev,
        maxxingDays: null,
        maxxingWindowStart: null,
      }));
    } else if (nextScope === 'custom' && canPickFewer) {
      const defaultFewer =
        summary.sweetSpots[0]?.requestedDays ?? Math.max(1, summary.fullBudgetDays - 1);
      onUpdateProfile((prev) => ({
        ...prev,
        maxxingDays: defaultFewer,
        maxxingWindowStart: null,
      }));
    }
  };

  const toggleAllowedMonth = (month: number): void => {
    onUpdateProfile((prev) => {
      const has = prev.maxxingAllowedMonths.includes(month);
      const nextMonths = has
        ? prev.maxxingAllowedMonths.filter((m) => m !== month)
        : [...prev.maxxingAllowedMonths, month].sort((a, b) => a - b);
      return {
        ...prev,
        maxxingAllowedMonths: nextMonths,
        maxxingWindowStart: null,
      };
    });
  };

  return (
    <section
      aria-labelledby="vacaciones-maxxing-heading"
      className="flex flex-col gap-5"
      data-testid="vacaciones-maxxing-panel"
    >
      <div className="ch-panel flex flex-col gap-4 p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 id="vacaciones-maxxing-heading" className="text-xl font-bold sm:text-2xl">
                Vacaciones maxxing {year}
              </h2>
              <ChBadge variant="positive">Todo de corrido</ChBadge>
            </div>
            <p className="mt-1 text-sm" style={{ color: 'var(--text-muted)' }}>
              Encuentra cuándo conviene pedir tus días de una sola vez para aprovechar los feriados
              intermedios y lograr la mayor racha libre sin interrupciones.
            </p>
          </div>
        </div>

        {canPickFewer ? (
          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,16rem)] sm:items-end">
              <ChSegmentedControl
                label="Cantidad de días a concentrar"
                name="maxxing-scope"
                size="sm"
                data-testid="maxxing-scope-control"
                options={scopeOptions}
                value={scopeValue}
                onChChange={(event) => {
                  if (typeof event.detail === 'string') {
                    handleScopeChange(event.detail);
                  }
                }}
              />

              {scopeValue === 'custom' ? (
                <DaysNumberInput
                  label="Días a pedir en esta racha"
                  name="maxxing-days"
                  data-testid="input-maxxing-days"
                  min={1}
                  max={summary.fullBudgetDays}
                  value={summary.effectiveTargetDays}
                  hint={
                    savedDays > 0
                      ? `Te guardas ${formatSavedDaysEs(savedDays)} en tu saldo`
                      : 'Usando todo tu saldo disponible'
                  }
                  onValueChange={(nextValue) => {
                    onUpdateProfile((prev) => ({
                      ...prev,
                      maxxingDays: nextValue,
                      maxxingWindowStart: null,
                    }));
                  }}
                />
              ) : null}
            </div>

            {summary.sweetSpots.length > 0 ? (
              <div className="flex flex-col gap-2">
                <span className="text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>
                  ¿Pedir menos días sin perder feriados? Mejores puntos de corte:
                </span>
                <div
                  className="flex flex-wrap items-center gap-2"
                  role="group"
                  aria-label="Puntos de corte sugeridos"
                >
                  <button
                    type="button"
                    className="ch-preset-chip"
                    data-testid="maxxing-chip-all"
                    aria-pressed={profile.maxxingDays === null}
                    onClick={() =>
                      onUpdateProfile((prev) => ({
                        ...prev,
                        maxxingDays: null,
                        maxxingWindowStart: null,
                      }))
                    }
                  >
                    <span className="ch-preset-dot" aria-hidden="true" />
                    Todos ({summary.fullBudgetDays}d)
                  </button>

                  {summary.sweetSpots.map((spot) => (
                    <button
                      key={spot.requestedDays}
                      type="button"
                      className="ch-preset-chip"
                      data-testid={`maxxing-sweet-spot-${spot.requestedDays}`}
                      aria-pressed={spot.isActive}
                      onClick={() =>
                        onUpdateProfile((prev) => ({
                          ...prev,
                          maxxingDays: spot.requestedDays,
                          maxxingWindowStart: null,
                        }))
                      }
                    >
                      <span className="ch-preset-dot" aria-hidden="true" />
                      {spot.requestedDays}d → {spot.totalDaysOff} seguidos (+
                      {formatNumberEs(spot.bonusFreeDays)} gratis)
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        ) : null}

        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>
              Meses permitidos para la racha (opcional)
            </span>
            {profile.maxxingAllowedMonths.length > 0 ? (
              <button
                type="button"
                className="text-xs font-semibold underline-offset-4 hover:underline"
                style={{ color: 'var(--accent)' }}
                data-testid="maxxing-months-clear"
                onClick={() =>
                  onUpdateProfile((prev) => ({
                    ...prev,
                    maxxingAllowedMonths: [],
                    maxxingWindowStart: null,
                  }))
                }
              >
                Quitar filtro
              </button>
            ) : null}
          </div>
          <div
            className="grid grid-cols-3 gap-1.5 sm:grid-cols-6"
            role="group"
            aria-label="Meses permitidos para la racha"
            data-testid="maxxing-months-grid"
          >
            {MONTH_NAMES_ES.map((monthName, idx) => {
              const monthNum = idx + 1;
              const allowed = profile.maxxingAllowedMonths.includes(monthNum);
              const isBlackout = profile.blackoutMonths.includes(monthNum);
              return (
                <button
                  key={monthNum}
                  type="button"
                  aria-label={isBlackout ? `${monthName} (mes bloqueado)` : monthName}
                  aria-pressed={allowed}
                  title={isBlackout ? 'Mes bloqueado en ajustes avanzados' : monthName}
                  data-testid={`maxxing-month-${monthNum}`}
                  onClick={() => toggleAllowedMonth(monthNum)}
                  className="rounded-md border px-2 py-1.5 text-xs font-semibold transition-colors"
                  style={
                    allowed
                      ? {
                          backgroundColor: isBlackout
                            ? 'var(--color-status-warning-background)'
                            : 'var(--color-status-positive-background)',
                          borderColor: isBlackout
                            ? 'var(--color-status-warning)'
                            : 'var(--color-status-positive)',
                          borderStyle: isBlackout ? 'dashed' : 'solid',
                          color: isBlackout
                            ? 'var(--color-status-warning)'
                            : 'var(--color-status-positive)',
                        }
                      : {
                          backgroundColor: 'var(--surface)',
                          borderColor: isBlackout ? 'var(--color-status-warning)' : 'var(--border)',
                          borderStyle: isBlackout ? 'dashed' : 'solid',
                          color: 'var(--text-muted)',
                          opacity: isBlackout ? 0.65 : undefined,
                          textDecoration: isBlackout ? 'line-through' : undefined,
                        }
                  }
                >
                  {monthName.slice(0, 3)}
                </button>
              );
            })}
          </div>
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            {profile.maxxingAllowedMonths.length > 0
              ? `La racha solo puede caer en ${profile.maxxingAllowedMonths
                  .map((m) => MONTH_NAMES_ES[m - 1].slice(0, 3))
                  .join(', ')}.`
              : 'Sin filtro: se evalúan todos los meses del año.'}
          </p>
        </div>
      </div>

      {selected === null ? (
        <div className="flex flex-col items-center gap-3">
          <ChEmptyState
            title="No hay una racha continua disponible"
            description={
              summary.fullBudgetDays === 0
                ? 'Ingresa al menos 1 día de vacaciones legales o administrativos para calcular tu mejor racha.'
                : profile.maxxingAllowedMonths.length > 0
                  ? 'Ninguna racha cabe en los meses seleccionados. Amplía los meses permitidos, revisa tus meses bloqueados o quita el filtro.'
                  : 'Revisa tus meses bloqueados o días excluidos manualmente para liberar días hábiles.'
            }
            size="sm"
          />
          {profile.maxxingAllowedMonths.length > 0 ? (
            <ChButton
              variant="secondary"
              size="sm"
              data-testid="maxxing-empty-clear-months"
              onChClick={() =>
                onUpdateProfile((prev) => ({
                  ...prev,
                  maxxingAllowedMonths: [],
                  maxxingWindowStart: null,
                }))
              }
            >
              Quitar filtro de meses
            </ChButton>
          ) : null}
        </div>
      ) : (
        <div className="ch-featured-panel p-5 sm:p-6" data-testid="maxxing-featured-card">
          <div className="flex flex-col gap-4 pl-2">
            <div className="flex flex-wrap items-center gap-2">
              <ChBadge variant="positive">
                {profile.maxxingWindowStart !== null ? 'Ventana elegida' : `Mejor racha ${year}`}
              </ChBadge>
              <ChBadge variant="default">{selected.totalDaysOff} días seguidos</ChBadge>
              <ChBadge variant="positive">+{formatNumberEs(selected.bonusFreeDays)} gratis</ChBadge>
              {profile.showMultiplier ? (
                <ChBadge variant={selected.multiplier >= 2 ? 'positive' : 'default'}>
                  {formatMultiplierEs(selected.multiplier, 1)}
                </ChBadge>
              ) : null}
            </div>

            <div>
              <h3
                className="text-xl font-bold leading-snug sm:text-2xl"
                style={{ color: 'var(--text)' }}
              >
                {selected.title} · {formatDateEsCL(selected.startDate, { shortMonth: true })} –{' '}
                {formatDateEsCL(selected.endDate, { shortMonth: true })}
              </h3>
              <p className="mt-1 text-sm font-medium" style={{ color: 'var(--accent)' }}>
                Pides {formatDaysShortEs(selected.ptoCost)} → {selected.totalDaysOff} días libres
                corridos sin interrupciones
              </p>
              {selected.holidayNames.length > 0 ? (
                <p className="mt-1 text-xs sm:text-sm" style={{ color: 'var(--text-muted)' }}>
                  <strong style={{ color: 'var(--text)' }}>Feriados incluidos:</strong>{' '}
                  {selected.holidayNames.join(' · ')}
                </p>
              ) : null}
              <p className="mt-0.5 text-xs" style={{ color: 'var(--text-muted)' }}>
                Retorno:{' '}
                {selected.returnToWorkDate
                  ? formatDateEsCL(selected.returnToWorkDate, {
                      includeWeekday: true,
                      includeYear: true,
                    })
                  : `primer día hábil de ${year + 1}`}
              </p>
            </div>

            <DayStrip
              size="lg"
              maxTiles={35}
              startDate={selected.startDate}
              endDate={selected.endDate}
              ptoDates={selected.ptoDates}
              daysByDate={daysByDate}
              label={`Secuencia de días de ${selected.title}`}
            />

            <div className="flex flex-wrap items-center gap-3 pt-1">
              {onJumpToMonth ? (
                <button
                  type="button"
                  onClick={() => onJumpToMonth(parseIsoDate(selected.startDate).month)}
                  className="text-xs font-semibold underline-offset-4 hover:underline"
                  style={{ color: 'var(--accent)' }}
                >
                  Ver en calendario →
                </button>
              ) : null}

              {hasManualOverrides ? (
                <ChButton
                  variant="ghost"
                  size="sm"
                  onChClick={() =>
                    onUpdateProfile((prev) => ({
                      ...prev,
                      manualOverrides: {},
                    }))
                  }
                >
                  Limpiar días fijados manualmente
                </ChButton>
              ) : null}
            </div>
          </div>
        </div>
      )}

      {summary.options.length > 1 ? (
        <div className="flex flex-col gap-3">
          <div>
            <h3 className="text-lg font-bold sm:text-xl" style={{ color: 'var(--text)' }}>
              Otras mejores fechas del año
            </h3>
            <p className="mt-0.5 text-xs sm:text-sm" style={{ color: 'var(--text-muted)' }}>
              Elige la época del año que más te acomode para tu racha completa.
            </p>
          </div>

          <div
            className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3"
            data-testid="maxxing-options-grid"
          >
            {summary.options.map((opt) => (
              <ChCard key={opt.id} data-testid={`maxxing-option-${opt.startDate}`}>
                <div className="flex h-full flex-col justify-between gap-3">
                  <div className="flex flex-col gap-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span
                        className="text-xs font-semibold uppercase tracking-wide"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        {formatDateEsCL(opt.startDate, { shortMonth: true })} –{' '}
                        {formatDateEsCL(opt.endDate, { shortMonth: true })}
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <ChBadge variant="positive">
                          +{formatNumberEs(opt.bonusFreeDays)} gratis
                        </ChBadge>
                        {profile.showMultiplier ? (
                          <ChBadge variant={opt.multiplier >= 2 ? 'positive' : 'default'}>
                            {formatMultiplierEs(opt.multiplier, 1)}
                          </ChBadge>
                        ) : null}
                      </div>
                    </div>

                    <h4
                      className="text-base font-bold leading-snug"
                      style={{ color: 'var(--text)' }}
                    >
                      {opt.title}
                    </h4>

                    <p className="text-sm font-medium" style={{ color: 'var(--accent)' }}>
                      Pides {formatDaysShortEs(opt.ptoCost)} → {opt.totalDaysOff} días seguidos
                    </p>

                    {opt.holidayNames.length > 0 ? (
                      <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                        <strong style={{ color: 'var(--text)' }}>Feriados:</strong>{' '}
                        {opt.holidayNames.join(' · ')}
                      </p>
                    ) : null}

                    <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                      Retorno:{' '}
                      {opt.returnToWorkDate
                        ? formatDateEsCL(opt.returnToWorkDate, {
                            includeWeekday: true,
                            includeYear: true,
                          })
                        : `primer día hábil de ${year + 1}`}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                    {opt.isSelected ? (
                      <ChBadge variant="positive" statusCue>
                        Elegida en tu plan
                      </ChBadge>
                    ) : (
                      <ChButton
                        variant="secondary"
                        size="sm"
                        onChClick={() =>
                          onUpdateProfile((prev) => ({
                            ...prev,
                            maxxingWindowStart: opt.startDate,
                          }))
                        }
                      >
                        Elegir estas fechas
                      </ChButton>
                    )}
                  </div>
                </div>
              </ChCard>
            ))}
          </div>
        </div>
      ) : null}
    </section>
  );
}
