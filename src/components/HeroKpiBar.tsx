'use client';

import type { ReactNode } from 'react';
import { ChBadge, ChButton, ChSelect, ChStat } from '@devschile/chucao/react';
import { formatMultiplierEs, formatNumberEs } from '@/engine';
import {
  CHILE_REGIONS,
  type ChileRegionCode,
  type IsoDate,
  type MaxxingWindowOption,
  type OptimizationMode,
  type PlanKpis,
  type PlannerProfile,
  type RemoteOverlayMode,
  type SupportedYear,
  type WorkSchedule,
} from '@/types';
import { applyQuickProfile, isQuickProfileActive, type QuickProfileId } from '@/lib/quick-profiles';
import { DaysNumberInput } from './DaysNumberInput';

export interface HeroKpiBarProps {
  year: SupportedYear;
  profile: PlannerProfile;
  activeAdvancedCount: number;
  kpis: PlanKpis;
  maxxingSelectedWindow?: MaxxingWindowOption | null;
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

const REMOTE_PACK_OPTIONS = [
  { label: 'EE.UU. (Feriados federales)', value: 'us' },
  { label: 'Sin feriados remotos', value: 'none' },
];

const REMOTE_MODE_OPTIONS: Array<{ label: string; value: RemoteOverlayMode }> = [
  { label: 'Seguir feriados de Chile', value: 'observe-cl' },
  { label: 'Feriados de EE.UU. libres', value: 'observe-client' },
  { label: 'Destacar cruces y puentes', value: 'highlight-overlaps' },
];

const QUICK_CHIPS: Array<{ id: QuickProfileId; label: string; testId: string }> = [
  { id: 'office', label: 'Oficina L–V', testId: 'chip-office' },
  { id: 'remote-us', label: 'Remoto EE.UU.', testId: 'chip-remote-us' },
  { id: 'shift-7x7', label: 'Turnos 7×7', testId: 'chip-shift-7x7' },
  { id: 'bank', label: 'Bancario', testId: 'chip-bank' },
  { id: 'art70', label: 'Art. 70', testId: 'chip-art70' },
];

function isRegionCode(value: string): value is ChileRegionCode {
  return CHILE_REGIONS.some((region) => region.code === value);
}

function isRemoteOverlayMode(value: string): value is RemoteOverlayMode {
  return value === 'observe-cl' || value === 'observe-client' || value === 'highlight-overlaps';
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
  maxxingSelectedWindow,
  onUpdateProfile,
  onModeChange,
  onOpenAdvanced,
  onShare,
  onDownloadIcs,
}: HeroKpiBarProps): ReactNode {
  const usedSplitHint =
    kpis.ptoUsedAdmin > 0
      ? `${formatNumberEs(kpis.ptoUsedLegal)} legales · ${formatNumberEs(kpis.ptoUsedAdmin)} adm.`
      : `${formatNumberEs(kpis.ptoUsedLegal)} de feriado legal`;

  const remainingSplitHint =
    kpis.ptoRemainingAdmin > 0
      ? `${formatNumberEs(kpis.ptoRemainingLegal)} legales · ${formatNumberEs(kpis.ptoRemainingAdmin)} adm.`
      : `${formatNumberEs(kpis.ptoRemainingLegal)} legales disponibles`;

  const multiplierFormatted = kpis.multiplier > 0 ? formatMultiplierEs(kpis.multiplier, 1) : '0,0×';
  const quickScheduleValue = getQuickScheduleValue(profile.schedule);
  const quickScheduleOptions =
    quickScheduleValue === 'custom'
      ? [...BASE_QUICK_SCHEDULE_OPTIONS, { label: 'Personalizada', value: 'custom' }]
      : BASE_QUICK_SCHEDULE_OPTIONS;

  const isMaxxingActive = profile.optimizationMode === 'vacaciones-maxxing';

  const ratioDenominator = Math.max(kpis.totalFreeDaysAchieved, kpis.ptoUsedTotal, 1);
  const usedPercent = Math.min(100, Math.round((kpis.ptoUsedTotal / ratioDenominator) * 100));

  const showBadges = kpis.overBudget || profile.enforceArt70;

  const usedLabel = `${formatNumberEs(kpis.ptoUsedTotal)} ${kpis.ptoUsedTotal === 1 ? 'día' : 'días'}`;
  const maxxingUsedLabel = maxxingSelectedWindow
    ? `${formatNumberEs(maxxingSelectedWindow.ptoCost)} ${maxxingSelectedWindow.ptoCost === 1 ? 'día' : 'días'}`
    : usedLabel;
  const headlineText =
    isMaxxingActive && maxxingSelectedWindow
      ? `Convierte ${maxxingUsedLabel} en ${maxxingSelectedWindow.totalDaysOff} días libres seguidos en ${year}`
      : kpis.ptoUsedTotal > 0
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
                hint="1 a 40 días · feriado legal anual"
                maxMessage="Máximo 40 días legales. Se ajustó a 40."
                minMessage="Mínimo 1 día legal. Se ajustó a 1."
                invalidMessage="Ingresa un número entero entre 1 y 40."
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

            {QUICK_CHIPS.map((chip) => (
              <button
                key={chip.id}
                type="button"
                className="ch-preset-chip"
                data-testid={chip.testId}
                aria-pressed={isQuickProfileActive(profile, chip.id)}
                onClick={() => onUpdateProfile((prev) => applyQuickProfile(prev, chip.id))}
              >
                <span className="ch-preset-dot" aria-hidden="true" />
                {chip.label}
              </button>
            ))}
          </div>

          {profile.remotePack !== 'none' ? (
            <div
              className="grid grid-cols-1 gap-3 sm:grid-cols-2"
              data-testid="hero-remote-controls"
            >
              <ChSelect
                label="Feriados remotos"
                name="remote-pack"
                data-testid="select-remote-pack"
                options={REMOTE_PACK_OPTIONS}
                value={profile.remotePack}
                onChChange={(event) => {
                  if (event.detail === 'none' || event.detail === 'us') {
                    const nextPack = event.detail;
                    onUpdateProfile((prev) => ({ ...prev, remotePack: nextPack }));
                  }
                }}
              />
              <ChSelect
                label="Modo de calendario remoto"
                name="remote-overlay-mode"
                data-testid="select-remote-mode"
                options={REMOTE_MODE_OPTIONS}
                value={profile.remoteOverlayMode}
                onChChange={(event) => {
                  if (typeof event.detail === 'string' && isRemoteOverlayMode(event.detail)) {
                    const nextMode = event.detail;
                    onUpdateProfile((prev) => ({ ...prev, remoteOverlayMode: nextMode }));
                  }
                }}
              />
            </div>
          ) : null}
        </div>

        <aside
          className="ch-panel flex flex-col gap-4 p-5 lg:col-span-5"
          aria-label="Resumen de métricas"
        >
          <div className="flex flex-col gap-2.5" data-testid="kpi-summary-bar" aria-live="polite">
            {profile.showMultiplier ? (
              <div style={{ color: 'var(--accent)' }}>
                <ChStat
                  label="Multiplicador"
                  value={multiplierFormatted}
                  hint={`${kpis.totalYearFreeDays} días libres en ${year}`}
                  tone="default"
                  data-testid="kpi-multiplier"
                />
              </div>
            ) : (
              <div style={{ color: 'var(--accent)' }}>
                <ChStat
                  label={`Días libres en ${year}`}
                  value={String(kpis.totalYearFreeDays)}
                  hint="Días del año en que no trabajas"
                  tone="default"
                  data-testid="kpi-year-free-days"
                />
              </div>
            )}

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
                value={formatNumberEs(kpis.ptoUsedTotal)}
                hint={usedSplitHint}
                tone="default"
                data-testid="kpi-pto-used"
              />
            </div>

            <ChStat
              label="Saldo restante"
              value={formatNumberEs(kpis.ptoRemainingTotal)}
              hint={remainingSplitHint}
              tone="default"
              data-testid="kpi-pto-remaining"
            />
          </div>

          <div className="flex flex-col gap-1.5" aria-hidden="true">
            <div className="flex items-center justify-between text-xs font-semibold tabular-nums">
              <span style={{ color: 'var(--accent)' }}>
                {formatNumberEs(kpis.ptoUsedTotal)}d pedidos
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
