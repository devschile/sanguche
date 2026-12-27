'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { ChBadge, ChSegmentedControl, ChStat } from '@devschile/chucao/react';
import { SUPPORTED_YEARS, type OptimizationMode, type PlanKpis, type SupportedYear } from '@/types';

export interface HeroKpiBarProps {
  year: SupportedYear;
  optimizationMode: OptimizationMode;
  enforceArt70: boolean;
  kpis: PlanKpis;
  theme: 'dark' | 'light';
  onModeChange: (mode: OptimizationMode) => void;
  onYearLinkClick: (targetYear: SupportedYear) => void;
  onToggleTheme: () => void;
}

const MODE_OPTIONS: Array<{ label: string; value: OptimizationMode }> = [
  { label: 'Máximo multiplicador', value: 'max-multiplier' },
  { label: 'Solo sánguches puros', value: 'pure-sandwiches' },
  { label: 'Recarga distribuida', value: 'distributed' },
];

function formatDaysNumber(value: number): string {
  return Number.isInteger(value) ? String(value) : String(value).replace('.', ',');
}

function isOptimizationMode(value: string): value is OptimizationMode {
  return value === 'max-multiplier' || value === 'pure-sandwiches' || value === 'distributed';
}

export function HeroKpiBar({
  year,
  optimizationMode,
  enforceArt70,
  kpis,
  theme,
  onModeChange,
  onYearLinkClick,
  onToggleTheme,
}: HeroKpiBarProps): ReactNode {
  const usedSplitHint =
    kpis.ptoUsedAdmin > 0
      ? `${formatDaysNumber(kpis.ptoUsedLegal)} legales · ${formatDaysNumber(kpis.ptoUsedAdmin)} adm.`
      : `${formatDaysNumber(kpis.ptoUsedLegal)} de feriado legal`;

  const remainingSplitHint =
    kpis.ptoRemainingAdmin > 0
      ? `${formatDaysNumber(kpis.ptoRemainingLegal)} legales · ${formatDaysNumber(kpis.ptoRemainingAdmin)} adm.`
      : `${formatDaysNumber(kpis.ptoRemainingLegal)} legales disponibles`;

  const multiplierFormatted = kpis.multiplier > 0 ? `${kpis.multiplier.toFixed(1)}×` : '0.0×';

  return (
    <section
      aria-label="Resumen del plan y controles rápidos"
      className="sticky top-0 z-20 border-b px-4 py-3 backdrop-blur-md sm:px-6"
      style={{
        backgroundColor: 'color-mix(in srgb, var(--bg) 86%, transparent)',
        borderColor: 'var(--border)',
      }}
    >
      <div className="ch-container flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <nav aria-label="Selector de año" className="inline-flex items-center gap-1.5">
              {SUPPORTED_YEARS.map((itemYear) => {
                const isActive = itemYear === year;
                return (
                  <Link
                    key={itemYear}
                    href={`/${itemYear}`}
                    onClick={() => {
                      if (!isActive) {
                        onYearLinkClick(itemYear);
                      }
                    }}
                    aria-current={isActive ? 'page' : undefined}
                    className="rounded-full border px-3 py-1 text-sm font-semibold transition-colors"
                    style={
                      isActive
                        ? {
                            backgroundColor: 'var(--accent)',
                            borderColor: 'var(--accent)',
                            color: 'var(--color-accent-text)',
                          }
                        : {
                            backgroundColor: 'var(--surface)',
                            borderColor: 'var(--border)',
                            color: 'var(--text)',
                          }
                    }
                  >
                    {itemYear}
                  </Link>
                );
              })}
            </nav>

            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={theme === 'dark' ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}
              className="rounded-full border px-3 py-1 text-xs font-semibold transition-colors"
              style={{
                backgroundColor: 'var(--surface)',
                borderColor: 'var(--border)',
                color: 'var(--text-muted)',
              }}
            >
              {theme === 'dark' ? 'Tema claro' : 'Tema oscuro'}
            </button>
          </div>

          <div className="max-w-full overflow-x-auto pb-0.5">
            <ChSegmentedControl
              label="Modo de optimización rápido"
              name="quick-optimization-mode"
              size="sm"
              options={MODE_OPTIONS}
              value={optimizationMode}
              onChChange={(event) => {
                const nextValue = event.detail;
                if (typeof nextValue === 'string' && isOptimizationMode(nextValue)) {
                  onModeChange(nextValue);
                }
              }}
            />
          </div>
        </div>

        <div
          className="grid grid-cols-2 gap-2.5 lg:grid-cols-4"
          data-testid="kpi-summary-bar"
          aria-live="polite"
        >
          <ChStat
            label="Días pedidos"
            value={formatDaysNumber(kpis.ptoUsedTotal)}
            hint={usedSplitHint}
            tone="default"
            data-testid="kpi-pto-used"
          />
          <ChStat
            label="Días libres logrados"
            value={String(kpis.totalFreeDaysAchieved)}
            hint={`Racha máx.: ${kpis.longestBreakDays} días`}
            tone="default"
            data-testid="kpi-free-days"
          />
          <ChStat
            label="Multiplicador"
            value={multiplierFormatted}
            hint={`${kpis.totalYearFreeDays} días libres en ${year}`}
            tone="default"
            data-testid="kpi-multiplier"
          />
          <ChStat
            label="Saldo restante"
            value={formatDaysNumber(kpis.ptoRemainingTotal)}
            hint={remainingSplitHint}
            tone="default"
            data-testid="kpi-pto-remaining"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {kpis.overBudget ? (
            <ChBadge variant="warning" data-testid="badge-over-budget">
              Presupuesto excedido
            </ChBadge>
          ) : null}
          {enforceArt70 ? (
            <ChBadge
              variant={kpis.art70Satisfied ? 'positive' : 'warning'}
              data-testid="badge-art70"
            >
              {kpis.art70Satisfied
                ? 'Art. 70 cumplido (10 días continuos)'
                : 'Art. 70 pendiente (10 días continuos)'}
            </ChBadge>
          ) : null}
        </div>
      </div>
    </section>
  );
}
