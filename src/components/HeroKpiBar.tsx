'use client';

import type { ReactNode } from 'react';
import { ChBadge, ChButton, ChSelect, ChStat } from '@devschile/chucao/react';
import {
  CHILE_REGIONS,
  type ChileRegionCode,
  type IsoDate,
  type OptimizationMode,
  type PlanKpis,
  type PlannerProfile,
  type SupportedYear,
  type WorkSchedule,
} from '@/types';
import { DaysNumberInput } from './DaysNumberInput';

export interface HeroKpiBarProps {
  year: SupportedYear;
  profile: PlannerProfile;
  activeAdvancedCount: number;
  kpis: PlanKpis;
  onUpdateProfile: (updater: (prev: PlannerProfile) => PlannerProfile) => void;
  onModeChange: (mode: OptimizationMode) => void;
  onOpenAdvanced: () => void;
  onShare: () => void;
  onDownloadIcs: () => void;
}

const REGION_OPTIONS = CHILE_REGIONS.map((region) => ({
  label: region.label,
  value: region.code,
}));

const BASE_QUICK_SCHEDULE_OPTIONS = [
  { label: 'L–V', value: 'lv' },
  { label: 'L–S', value: 'ls' },
  { label: 'L–J (4 días)', value: 'lj' },
  { label: 'Turno 4×4', value: 'shift-4x4' },
  { label: 'Turno 7×7', value: 'shift-7x7' },
  { label: 'Turno 14×14', value: 'shift-14x14' },
];

function formatDaysNumber(value: number): string {
  return Number.isInteger(value) ? String(value) : String(value).replace('.', ',');
}

function isRegionCode(value: string): value is ChileRegionCode {
  return CHILE_REGIONS.some((region) => region.code === value);
}

function getQuickScheduleValue(schedule: WorkSchedule): string {
  if (schedule.kind === 'weekly') {
    if (schedule.preset === 'lv' || schedule.preset === 'ls' || schedule.preset === 'lj') {
      return schedule.preset;
    }
    return 'custom';
  }
  if (schedule.preset === '4x4' || schedule.preset === '7x7' || schedule.preset === '14x14') {
    return `shift-${schedule.preset}`;
  }
  return 'custom';
}

function scheduleFromQuickValue(value: string, prev: PlannerProfile): WorkSchedule | null {
  switch (value) {
    case 'lv':
      return { kind: 'weekly', preset: 'lv', workdays: [1, 2, 3, 4, 5] };
    case 'ls':
      return { kind: 'weekly', preset: 'ls', workdays: [1, 2, 3, 4, 5, 6] };
    case 'lj':
      return { kind: 'weekly', preset: 'lj', workdays: [1, 2, 3, 4] };
    case 'shift-4x4':
      return {
        kind: 'shift',
        preset: '4x4',
        onDays: 4,
        offDays: 4,
        anchorDate:
          prev.schedule.kind === 'shift'
            ? prev.schedule.anchorDate
            : (`${prev.year}-01-01` as IsoDate),
      };
    case 'shift-7x7':
      return {
        kind: 'shift',
        preset: '7x7',
        onDays: 7,
        offDays: 7,
        anchorDate:
          prev.schedule.kind === 'shift'
            ? prev.schedule.anchorDate
            : (`${prev.year}-01-01` as IsoDate),
      };
    case 'shift-14x14':
      return {
        kind: 'shift',
        preset: '14x14',
        onDays: 14,
        offDays: 14,
        anchorDate:
          prev.schedule.kind === 'shift'
            ? prev.schedule.anchorDate
            : (`${prev.year}-01-01` as IsoDate),
      };
    default:
      return null;
  }
}

export function HeroKpiBar({
  year,
  profile,
  activeAdvancedCount,
  kpis,
  onUpdateProfile,
  onModeChange,
  onOpenAdvanced,
  onShare,
  onDownloadIcs,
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
  const quickScheduleValue = getQuickScheduleValue(profile.schedule);
  const quickScheduleOptions =
    quickScheduleValue === 'custom'
      ? [...BASE_QUICK_SCHEDULE_OPTIONS, { label: 'Personalizada', value: 'custom' }]
      : BASE_QUICK_SCHEDULE_OPTIONS;

  const isOfficePresetActive =
    profile.schedule.kind === 'weekly' &&
    profile.schedule.preset === 'lv' &&
    profile.remotePack === 'none' &&
    !profile.includeBankHoliday &&
    !profile.enforceArt70;

  const isRemoteUsActive = profile.remotePack === 'us';
  const isShift7x7Active = profile.schedule.kind === 'shift' && profile.schedule.preset === '7x7';
  const isMaxxingActive = profile.optimizationMode === 'vacaciones-maxxing';

  const ratioDenominator = Math.max(kpis.totalFreeDaysAchieved, kpis.ptoUsedTotal, 1);
  const usedPercent = Math.min(100, Math.round((kpis.ptoUsedTotal / ratioDenominator) * 100));

  const showBadges = kpis.overBudget || profile.enforceArt70;

  const usedLabel = `${formatDaysNumber(kpis.ptoUsedTotal)} ${kpis.ptoUsedTotal === 1 ? 'día' : 'días'}`;
  const headlineText =
    kpis.ptoUsedTotal > 0
      ? isMaxxingActive
        ? `Convierte ${usedLabel} en ${kpis.longestBreakDays} días libres seguidos en ${year}`
        : `Convierte ${usedLabel} en ${kpis.totalFreeDaysAchieved} días libres en ${year}`
      : `Optimiza tus feriados y vacaciones en Chile ${year}`;

  return (
    <section
      aria-label="Resumen del plan y configuración rápida"
      className="ch-container px-4 pt-6 pb-2 sm:px-6 sm:pt-8"
    >
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        <div className="flex flex-col gap-5 lg:col-span-7">
          <div>
            <h1 className="text-3xl font-bold tracking-tight sm:text-4xl lg:text-[2.5rem] lg:leading-[1.12]">
              {headlineText}
            </h1>
            <p
              className="mt-3 max-w-xl text-sm leading-relaxed sm:text-base"
              style={{ color: 'var(--text-muted)' }}
            >
              Planifica tus vacaciones y feriados de Chile según tu jornada, turnos, región o
              calendario remoto. Sin login.
            </p>
          </div>

          <div className="flex flex-col gap-3" data-testid="hero-quick-controls">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <DaysNumberInput
                label="Vacaciones legales"
                name="legal-days"
                data-testid="input-legal-days"
                min={1}
                max={40}
                value={profile.legalDays}
                onValueChange={(nextValue) => {
                  onUpdateProfile((prev) => ({ ...prev, legalDays: nextValue }));
                }}
              />

              <ChSelect
                label="Jornada"
                name="quick-schedule"
                options={quickScheduleOptions}
                value={quickScheduleValue}
                onChChange={(event) => {
                  if (typeof event.detail !== 'string') {
                    return;
                  }
                  const nextValue = event.detail;
                  onUpdateProfile((prev) => {
                    const nextSchedule = scheduleFromQuickValue(nextValue, prev);
                    if (!nextSchedule) {
                      return prev;
                    }
                    return { ...prev, schedule: nextSchedule };
                  });
                }}
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
              <ChSelect
                label="Región / Comuna"
                name="chile-region"
                data-testid="select-region"
                options={REGION_OPTIONS}
                value={profile.region}
                onChChange={(event) => {
                  if (typeof event.detail === 'string' && isRegionCode(event.detail)) {
                    const nextRegion = event.detail;
                    onUpdateProfile((prev) => ({ ...prev, region: nextRegion }));
                  }
                }}
              />

              <div className="sm:pb-0.5">
                <ChButton variant="secondary" size="sm" onChClick={onOpenAdvanced}>
                  {activeAdvancedCount > 0 ? `Más ajustes (${activeAdvancedCount})` : 'Más ajustes'}
                </ChButton>
              </div>
            </div>
          </div>

          <div
            className="flex flex-wrap items-center gap-2"
            role="group"
            aria-label="Perfiles rápidos"
          >
            <button
              type="button"
              className="ch-preset-chip"
              data-testid="chip-vacaciones-maxxing"
              aria-pressed={isMaxxingActive}
              onClick={() =>
                onModeChange(isMaxxingActive ? 'max-multiplier' : 'vacaciones-maxxing')
              }
            >
              <span className="ch-preset-dot" aria-hidden="true" />
              Vacaciones maxxing
            </button>

            <button
              type="button"
              className="ch-preset-chip"
              aria-pressed={isOfficePresetActive}
              onClick={() =>
                onUpdateProfile((prev) => ({
                  ...prev,
                  schedule: { kind: 'weekly', preset: 'lv', workdays: [1, 2, 3, 4, 5] },
                  remotePack: 'none',
                  includeBankHoliday: false,
                  enforceArt70: false,
                }))
              }
            >
              <span className="ch-preset-dot" aria-hidden="true" />
              Oficina L–V
            </button>

            <button
              type="button"
              className="ch-preset-chip"
              aria-pressed={isRemoteUsActive}
              onClick={() =>
                onUpdateProfile((prev) => ({
                  ...prev,
                  remotePack: prev.remotePack === 'us' ? 'none' : 'us',
                }))
              }
            >
              <span className="ch-preset-dot" aria-hidden="true" />
              Remoto EE.UU.
            </button>

            <button
              type="button"
              className="ch-preset-chip"
              aria-pressed={isShift7x7Active}
              onClick={() =>
                onUpdateProfile((prev) => ({
                  ...prev,
                  schedule:
                    prev.schedule.kind === 'shift' && prev.schedule.preset === '7x7'
                      ? { kind: 'weekly', preset: 'lv', workdays: [1, 2, 3, 4, 5] }
                      : {
                          kind: 'shift',
                          preset: '7x7',
                          onDays: 7,
                          offDays: 7,
                          anchorDate: `${prev.year}-01-01` as IsoDate,
                        },
                }))
              }
            >
              <span className="ch-preset-dot" aria-hidden="true" />
              Turnos 7×7
            </button>

            <button
              type="button"
              className="ch-preset-chip"
              aria-pressed={profile.includeBankHoliday}
              onClick={() =>
                onUpdateProfile((prev) => ({
                  ...prev,
                  includeBankHoliday: !prev.includeBankHoliday,
                }))
              }
            >
              <span className="ch-preset-dot" aria-hidden="true" />
              Bancario
            </button>

            <button
              type="button"
              className="ch-preset-chip"
              aria-pressed={profile.enforceArt70}
              onClick={() =>
                onUpdateProfile((prev) => ({
                  ...prev,
                  enforceArt70: !prev.enforceArt70,
                }))
              }
            >
              <span className="ch-preset-dot" aria-hidden="true" />
              Art. 70
            </button>
          </div>
        </div>

        <aside
          className="ch-panel flex flex-col gap-4 p-5 lg:col-span-5"
          aria-label="Resumen de métricas"
        >
          <div className="flex flex-col gap-2.5" data-testid="kpi-summary-bar" aria-live="polite">
            <div style={{ color: 'var(--accent)' }}>
              <ChStat
                label="Multiplicador"
                value={multiplierFormatted}
                hint={`${kpis.totalYearFreeDays} días libres en ${year}`}
                tone="default"
                data-testid="kpi-multiplier"
              />
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <ChStat
                label="Días libres logrados"
                value={String(kpis.totalFreeDaysAchieved)}
                hint={`Racha máx.: ${kpis.longestBreakDays} días`}
                tone="default"
                data-testid="kpi-free-days"
              />
              <ChStat
                label="Días pedidos"
                value={formatDaysNumber(kpis.ptoUsedTotal)}
                hint={usedSplitHint}
                tone="default"
                data-testid="kpi-pto-used"
              />
            </div>

            <ChStat
              label="Saldo restante"
              value={formatDaysNumber(kpis.ptoRemainingTotal)}
              hint={remainingSplitHint}
              tone="default"
              data-testid="kpi-pto-remaining"
            />
          </div>

          <div className="flex flex-col gap-1.5" aria-hidden="true">
            <div className="flex items-center justify-between text-xs font-semibold tabular-nums">
              <span style={{ color: 'var(--accent)' }}>
                {formatDaysNumber(kpis.ptoUsedTotal)}d pedidos
              </span>
              <span style={{ color: 'var(--color-status-positive)' }}>
                {kpis.totalFreeDaysAchieved}d libres
              </span>
            </div>
            <div
              className="flex h-2 w-full overflow-hidden rounded-full"
              style={{ backgroundColor: 'var(--color-status-positive-background)' }}
            >
              <div
                style={{
                  width: `${usedPercent}%`,
                  backgroundColor: 'var(--accent)',
                }}
              />
              <div
                style={{
                  width: `${Math.max(0, 100 - usedPercent)}%`,
                  backgroundColor: 'var(--color-status-positive)',
                }}
              />
            </div>
          </div>

          {showBadges ? (
            <div className="flex flex-wrap items-center gap-2">
              {kpis.overBudget ? (
                <ChBadge variant="warning" data-testid="badge-over-budget">
                  Presupuesto excedido
                </ChBadge>
              ) : null}
              {profile.enforceArt70 ? (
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
          ) : null}

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <ChButton variant="primary" size="sm" onChClick={onShare}>
              Compartir enlace
            </ChButton>
            <ChButton variant="secondary" size="sm" onChClick={onDownloadIcs}>
              Descargar .ics
            </ChButton>
          </div>
        </aside>
      </div>
    </section>
  );
}
