'use client';

import { useState, type ReactNode } from 'react';
import { ChBadge, ChButton, ChCard, ChEmptyState } from '@devschile/chucao/react';
import { formatDateEsCL } from '@/engine';
import type { SandwichOpportunity, SupportedYear } from '@/types';

export interface TopSandwichesProps {
  year: SupportedYear;
  opportunities: readonly SandwichOpportunity[];
  onToggleSandwich: (opportunity: SandwichOpportunity, action: 'apply' | 'remove') => void;
}

const DEFAULT_VISIBLE_COUNT = 6;

function formatCostEs(cost: number): string {
  const num = Number.isInteger(cost) ? String(cost) : String(cost).replace('.', ',');
  return `${num} ${cost === 1 ? 'día hábil' : 'días hábiles'}`;
}

export function TopSandwiches({
  year,
  opportunities,
  onToggleSandwich,
}: TopSandwichesProps): ReactNode {
  const [showAll, setShowAll] = useState(false);

  const visibleItems = showAll ? opportunities : opportunities.slice(0, DEFAULT_VISIBLE_COUNT);
  const hasMore = opportunities.length > DEFAULT_VISIBLE_COUNT;

  return (
    <section aria-labelledby="top-sandwiches-heading" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 id="top-sandwiches-heading" className="text-xl font-bold sm:text-2xl">
            Top Sánguches {year}
          </h2>
          <p className="mt-1 text-sm" style={{ color: 'var(--text-muted)' }}>
            Mejores puentes y escapadas calculados para tu jornada, región y feriados activos.
          </p>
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
          {visibleItems.map((opp) => {
            const rangeText = `${formatDateEsCL(opp.startDate, { shortMonth: true })} – ${formatDateEsCL(opp.endDate, { shortMonth: true })}`;
            const ptoList = opp.ptoDates
              .map((d) => formatDateEsCL(d, { includeWeekday: true, shortMonth: true }))
              .join(', ');

            return (
              <ChCard key={opp.id} data-testid={`sandwich-card-${opp.id}`}>
                <div className="flex h-full flex-col justify-between gap-4 p-4">
                  <div className="flex flex-col gap-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span
                        className="text-xs font-semibold uppercase tracking-wide"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        {rangeText}
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <ChBadge variant={opp.multiplier >= 3 ? 'positive' : 'default'}>
                          {opp.multiplier.toFixed(1)}×
                        </ChBadge>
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

                    <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                      <strong style={{ color: 'var(--text)' }}>Pedir:</strong> {ptoList}
                    </p>

                    {opp.holidayNames.length > 0 ? (
                      <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                        <strong style={{ color: 'var(--text)' }}>Feriados:</strong>{' '}
                        {opp.holidayNames.join(' · ')}
                      </p>
                    ) : null}
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2">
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
            );
          })}
        </div>
      )}
    </section>
  );
}
