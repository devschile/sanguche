'use client';

import { useState, type ReactNode } from 'react';
import { ChBadge, ChButton, ChCard, ChEmptyState } from '@devschile/chucao/react';
import { formatDateEsCL, formatMultiplierEs, formatNumberEs, parseIsoDate } from '@/engine';
import type { IsoDate, ResolvedDay, SandwichOpportunity, SupportedYear } from '@/types';
import { DayStrip } from './DayStrip';

export interface TopSandwichesProps {
  year: SupportedYear;
  opportunities: readonly SandwichOpportunity[];
  daysByDate: ReadonlyMap<IsoDate, ResolvedDay>;
  isMaxxingMode?: boolean;
  showMultiplier?: boolean;
  onToggleSandwich: (opportunity: SandwichOpportunity, action: 'apply' | 'remove') => void;
  onJumpToMonth?: (month: number) => void;
}

const DEFAULT_VISIBLE_COUNT = 6;

function formatCostEs(cost: number): string {
  return `${formatNumberEs(cost)} ${cost === 1 ? 'día hábil' : 'días hábiles'}`;
}

export function TopSandwiches({
  year,
  opportunities,
  daysByDate,
  isMaxxingMode = false,
  showMultiplier = false,
  onToggleSandwich,
  onJumpToMonth,
}: TopSandwichesProps): ReactNode {
  const [showAll, setShowAll] = useState(false);

  const featured = !isMaxxingMode && opportunities.length > 1 ? opportunities[0] : null;
  const gridSource = featured ? opportunities.slice(1) : opportunities;
  const visibleItems = showAll ? gridSource : gridSource.slice(0, DEFAULT_VISIBLE_COUNT);
  const hasMore = gridSource.length > DEFAULT_VISIBLE_COUNT;

  const renderRangeLabel = (opp: SandwichOpportunity): ReactNode => {
    const rangeText = `${formatDateEsCL(opp.startDate, { shortMonth: true })} – ${formatDateEsCL(opp.endDate, { shortMonth: true })}`;
    if (!onJumpToMonth) {
      return (
        <span
          className="text-xs font-semibold uppercase tracking-wide"
          style={{ color: 'var(--text-muted)' }}
        >
          {rangeText}
        </span>
      );
    }

    const startMonth = parseIsoDate(opp.startDate).month;
    return (
      <button
        type="button"
        onClick={() => onJumpToMonth(startMonth)}
        className="text-left text-xs font-semibold uppercase tracking-wide underline-offset-4 hover:underline"
        style={{ color: 'var(--text-muted)' }}
      >
        {rangeText}
      </button>
    );
  };

  return (
    <div className="flex flex-col gap-6">
      {featured ? (
        <section
          aria-labelledby="featured-sandwich-heading"
          className="ch-featured-panel p-5 sm:p-6"
          data-testid="featured-sandwich-card"
        >
          <div className="flex flex-col gap-4 pl-2 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex min-w-0 flex-1 flex-col gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <ChBadge
                  variant={showMultiplier && featured.multiplier >= 3 ? 'positive' : 'default'}
                >
                  {showMultiplier
                    ? `Mejor jugada ${year} · ${formatMultiplierEs(featured.multiplier, 1)}`
                    : `Mejor jugada ${year}`}
                </ChBadge>
                {featured.isBlockedByBlackout ? (
                  <ChBadge variant="warning">Mes bloqueado</ChBadge>
                ) : null}
                {featured.isApplied ? (
                  <ChBadge variant="positive" statusCue>
                    Aplicado en tu plan
                  </ChBadge>
                ) : null}
              </div>

              <div>
                <h2
                  id="featured-sandwich-heading"
                  className="text-xl font-bold leading-snug sm:text-2xl"
                  style={{ color: 'var(--text)' }}
                >
                  {featured.title} · {formatDateEsCL(featured.startDate, { shortMonth: true })} –{' '}
                  {formatDateEsCL(featured.endDate, { shortMonth: true })}
                </h2>
                <p className="mt-1 text-sm font-medium" style={{ color: 'var(--accent)' }}>
                  Pides {formatCostEs(featured.ptoCost)} → {featured.totalDaysOff} días libres
                  corridos
                </p>
              </div>

              <DayStrip
                size="lg"
                startDate={featured.startDate}
                endDate={featured.endDate}
                ptoDates={featured.ptoDates}
                daysByDate={daysByDate}
                label={`Días de ${featured.title}`}
              />
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-3 lg:flex-col lg:items-end">
              {featured.isApplied ? (
                <ChButton
                  variant="secondary"
                  size="sm"
                  onChClick={() => onToggleSandwich(featured, 'remove')}
                >
                  Quitar
                </ChButton>
              ) : (
                <ChButton
                  variant="primary"
                  size="sm"
                  onChClick={() => onToggleSandwich(featured, 'apply')}
                >
                  Aplicar este sánguche
                </ChButton>
              )}

              {onJumpToMonth ? (
                <button
                  type="button"
                  onClick={() => onJumpToMonth(parseIsoDate(featured.startDate).month)}
                  className="text-xs font-semibold underline-offset-4 hover:underline"
                  style={{ color: 'var(--accent)' }}
                >
                  Ver en calendario →
                </button>
              ) : null}
            </div>
          </div>
        </section>
      ) : null}

      <section aria-labelledby="top-sandwiches-heading" className="flex flex-col gap-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 id="top-sandwiches-heading" className="text-xl font-bold sm:text-2xl">
              Top Sánguches {year}
            </h2>
            <p className="mt-1 text-sm" style={{ color: 'var(--text-muted)' }}>
              Mejores puentes y escapadas calculados para tu jornada, región y feriados activos.
            </p>
            {isMaxxingMode ? (
              <p className="mt-1 text-xs" style={{ color: 'var(--accent)' }}>
                En modo Vacaciones maxxing, aplicar un sánguche fija esos días manualmente y
                descuenta saldo de tu racha continua.
              </p>
            ) : null}
          </div>
          {hasMore ? (
            <ChButton variant="ghost" size="sm" onChClick={() => setShowAll((prev) => !prev)}>
              {showAll ? 'Ver menos' : `Ver todas (${opportunities.length})`}
            </ChButton>
          ) : null}
        </div>

        {opportunities.length === 0 ? (
          <ChEmptyState
            title="Sin oportunidades de sánguche disponibles"
            description="Ajusta tu jornada, región o meses bloqueados para descubrir puentes con feriados."
            size="sm"
          />
        ) : (
          <div
            className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3"
            data-testid="top-sandwiches-grid"
          >
            {visibleItems.map((opp) => (
              <ChCard key={opp.id} data-testid={`sandwich-card-${opp.id}`}>
                <div className="flex h-full flex-col justify-between gap-3">
                  <div className="flex flex-col gap-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      {renderRangeLabel(opp)}
                      <div className="flex flex-wrap items-center gap-1.5">
                        {showMultiplier ? (
                          <ChBadge variant={opp.multiplier >= 3 ? 'positive' : 'default'}>
                            {formatMultiplierEs(opp.multiplier, 1)}
                          </ChBadge>
                        ) : null}
                        {opp.isBlockedByBlackout ? (
                          <ChBadge variant="warning">Mes bloqueado</ChBadge>
                        ) : null}
                      </div>
                    </div>

                    <h3
                      className="text-base font-bold leading-snug"
                      style={{ color: 'var(--text)' }}
                    >
                      {opp.title}
                    </h3>

                    <p className="text-sm font-medium" style={{ color: 'var(--accent)' }}>
                      Pides {formatCostEs(opp.ptoCost)} → {opp.totalDaysOff} días libres corridos
                    </p>

                    {opp.holidayNames.length > 0 ? (
                      <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                        <strong style={{ color: 'var(--text)' }}>Feriados:</strong>{' '}
                        {opp.holidayNames.join(' · ')}
                      </p>
                    ) : null}

                    <div className="pt-1">
                      <DayStrip
                        size="sm"
                        startDate={opp.startDate}
                        endDate={opp.endDate}
                        ptoDates={opp.ptoDates}
                        daysByDate={daysByDate}
                        label={`Días de ${opp.title}`}
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                    <ChBadge
                      variant={opp.isApplied ? 'positive' : 'default'}
                      statusCue={opp.isApplied}
                    >
                      {opp.isApplied ? 'Aplicado en tu plan' : 'Disponible'}
                    </ChBadge>

                    {opp.isApplied ? (
                      <ChButton
                        variant="secondary"
                        size="sm"
                        onChClick={() => onToggleSandwich(opp, 'remove')}
                      >
                        Quitar
                      </ChButton>
                    ) : (
                      <ChButton
                        variant="primary"
                        size="sm"
                        onChClick={() => onToggleSandwich(opp, 'apply')}
                      >
                        Aplicar este sánguche
                      </ChButton>
                    )}
                  </div>
                </div>
              </ChCard>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
