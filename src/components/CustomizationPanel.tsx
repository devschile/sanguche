'use client';

import { useState, type ReactNode } from 'react';
import {
  ChAccordion,
  ChBadge,
  ChButton,
  ChCard,
  ChDivider,
  ChDrawer,
  ChInput,
  ChNumberInput,
  ChSegmentedControl,
  ChSelect,
  ChSwitch,
} from '@devschile/chucao/react';
import { MONTH_NAMES_ES } from '@/engine';
import {
  CHILE_REGIONS,
  isValidIsoDate,
  type ChileRegionCode,
  type IsoDate,
  type IsoWeekday,
  type LockedDateEntry,
  type OptimizationMode,
  type PlannerProfile,
  type RemoteOverlayMode,
  type RemotePackId,
  type SchedulePreset,
  type ShiftPreset,
  type VisperaMode,
} from '@/types';

export interface CustomizationPanelProps {
  profile: PlannerProfile;
  syncVersion: number;
  onUpdateProfile: (updater: (prev: PlannerProfile) => PlannerProfile) => void;
  onModeChange: (mode: OptimizationMode) => void;
}

const OPTIMIZATION_OPTIONS: Array<{ label: string; value: OptimizationMode }> = [
  { label: 'Máximo multiplicador (exprimir al máximo)', value: 'max-multiplier' },
  { label: 'Solo sánguches puros (1 día → 4 días)', value: 'pure-sandwiches' },
  { label: 'Recarga distribuida (escapadas todo el año)', value: 'distributed' },
];

const REGION_OPTIONS = CHILE_REGIONS.map((r) => ({
  label: r.label,
  value: r.code,
}));

const SCHEDULE_KIND_OPTIONS = [
  { label: 'Semanal', value: 'weekly' },
  { label: 'Turnos rotativos', value: 'shift' },
];

const WEEKLY_PRESETS: Array<{ preset: SchedulePreset; label: string; workdays: IsoWeekday[] }> = [
  { preset: 'lv', label: 'L–V', workdays: [1, 2, 3, 4, 5] },
  { preset: 'ls', label: 'L–S', workdays: [1, 2, 3, 4, 5, 6] },
  { preset: 'lj', label: 'L–J (4 días)', workdays: [1, 2, 3, 4] },
];

const SHIFT_PRESETS: Array<{
  preset: ShiftPreset;
  label: string;
  onDays: number;
  offDays: number;
}> = [
  { preset: '4x4', label: '4×4', onDays: 4, offDays: 4 },
  { preset: '7x7', label: '7×7', onDays: 7, offDays: 7 },
  { preset: '14x14', label: '14×14', onDays: 14, offDays: 14 },
];

const WEEKDAY_BUTTONS: Array<{ day: IsoWeekday; short: string; full: string }> = [
  { day: 1, short: 'Lun', full: 'Lunes' },
  { day: 2, short: 'Mar', full: 'Martes' },
  { day: 3, short: 'Mié', full: 'Miércoles' },
  { day: 4, short: 'Jue', full: 'Jueves' },
  { day: 5, short: 'Vie', full: 'Viernes' },
  { day: 6, short: 'Sáb', full: 'Sábado' },
  { day: 7, short: 'Dom', full: 'Domingo' },
];

const VISPERA_OPTIONS: Array<{ label: string; value: VisperaMode }> = [
  { label: 'Día laboral normal', value: 'normal' },
  { label: 'Medio día (0,5)', value: 'half' },
  { label: 'Libre de empresa', value: 'off' },
];

const REMOTE_PACK_OPTIONS: Array<{ label: string; value: RemotePackId }> = [
  { label: 'Sin feriados remotos', value: 'none' },
  { label: 'EE.UU. (Feriados federales)', value: 'us' },
];

const REMOTE_MODE_OPTIONS: Array<{ label: string; value: RemoteOverlayMode }> = [
  { label: 'Seguir feriados de Chile', value: 'observe-cl' },
  { label: 'Seguir feriados del cliente', value: 'observe-client' },
  { label: 'Destacar cruces y puentes', value: 'highlight-overlaps' },
];

const LOCKED_KIND_OPTIONS: Array<{ label: string; value: LockedDateEntry['kind'] }> = [
  { label: 'Libre de empresa', value: 'company-off' },
  { label: 'Vacación personal fija', value: 'personal-pto' },
];

const ACCORDION_ITEMS = [
  { value: 'schedule', title: 'Jornada laboral y turnos rotativos' },
  { value: 'visperas-remote', title: 'Vísperas y feriados remotos (desde Chile)' },
  { value: 'rules-locked', title: 'Art. 70, meses bloqueados y fechas fijas' },
];

function clampInt(raw: string, min: number, max: number, fallback: number): number {
  const parsed = Number.parseInt(raw, 10);
  if (Number.isNaN(parsed)) {
    return fallback;
  }
  return Math.max(min, Math.min(max, parsed));
}

function isOptimizationMode(value: string): value is OptimizationMode {
  return value === 'max-multiplier' || value === 'pure-sandwiches' || value === 'distributed';
}

function isVisperaMode(value: string): value is VisperaMode {
  return value === 'normal' || value === 'half' || value === 'off';
}

function isRemotePackId(value: string): value is RemotePackId {
  return value === 'none' || value === 'us';
}

function isRemoteOverlayMode(value: string): value is RemoteOverlayMode {
  return value === 'observe-cl' || value === 'observe-client' || value === 'highlight-overlaps';
}

function isRegionCode(value: string): value is ChileRegionCode {
  return CHILE_REGIONS.some((region) => region.code === value);
}

export function CustomizationPanel({
  profile,
  syncVersion,
  onUpdateProfile,
  onModeChange,
}: CustomizationPanelProps): ReactNode {
  const [openAccordion, setOpenAccordion] = useState<string | undefined>(undefined);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [shiftPresetVersion, setShiftPresetVersion] = useState(0);

  const [newLockedDateInput, setNewLockedDateInput] = useState<string | null>(null);
  const newLockedDate =
    newLockedDateInput !== null && newLockedDateInput.startsWith(`${profile.year}-`)
      ? newLockedDateInput
      : `${profile.year}-07-15`;
  const [newLockedLabel, setNewLockedLabel] = useState<string>('');
  const [newLockedKind, setNewLockedKind] = useState<LockedDateEntry['kind']>('company-off');
  const [lockedError, setLockedError] = useState<string | null>(null);

  const handleLegalDays = (raw: string): void => {
    if (raw.trim() === '') {
      return;
    }
    const nextValue = clampInt(raw, 0, 40, profile.legalDays);
    onUpdateProfile((prev) => ({ ...prev, legalDays: nextValue }));
  };

  const handleAdminDays = (raw: string): void => {
    if (raw.trim() === '') {
      return;
    }
    const nextValue = clampInt(raw, 0, 10, profile.adminDays);
    onUpdateProfile((prev) => ({ ...prev, adminDays: nextValue }));
  };

  const handleScheduleKindChange = (kind: string): void => {
    if (kind === 'weekly') {
      onUpdateProfile((prev) => ({
        ...prev,
        schedule: { kind: 'weekly', preset: 'lv', workdays: [1, 2, 3, 4, 5] },
      }));
    } else if (kind === 'shift') {
      setShiftPresetVersion((v) => v + 1);
      onUpdateProfile((prev) => ({
        ...prev,
        schedule: {
          kind: 'shift',
          preset: '7x7',
          onDays: 7,
          offDays: 7,
          anchorDate: `${prev.year}-01-01` as IsoDate,
        },
      }));
    }
  };

  const handleToggleWeekday = (day: IsoWeekday): void => {
    onUpdateProfile((prev) => {
      if (prev.schedule.kind !== 'weekly') {
        return prev;
      }
      const exists = prev.schedule.workdays.includes(day);
      const nextDays = exists
        ? prev.schedule.workdays.filter((d) => d !== day)
        : [...prev.schedule.workdays, day].sort((a, b) => a - b);
      return {
        ...prev,
        schedule: {
          kind: 'weekly',
          preset: 'custom',
          workdays: nextDays,
        },
      };
    });
  };

  const handleToggleBlackoutMonth = (month: number): void => {
    onUpdateProfile((prev) => {
      const exists = prev.blackoutMonths.includes(month);
      const nextMonths = exists
        ? prev.blackoutMonths.filter((m) => m !== month)
        : [...prev.blackoutMonths, month].sort((a, b) => a - b);
      return {
        ...prev,
        blackoutMonths: nextMonths,
      };
    });
  };

  const handleAddLockedDate = (): void => {
    const trimmedLabel = newLockedLabel.trim();
    if (!isValidIsoDate(newLockedDate) || !newLockedDate.startsWith(`${profile.year}-`)) {
      setLockedError(`Ingresa una fecha válida dentro de ${profile.year}.`);
      return;
    }
    if (trimmedLabel.length === 0 || trimmedLabel.length > 80) {
      setLockedError('Escribe un motivo breve (entre 1 y 80 caracteres).');
      return;
    }
    if (profile.lockedDates.length >= 50) {
      setLockedError('Puedes agregar un máximo de 50 fechas fijas.');
      return;
    }
    const isoDate = newLockedDate;
    onUpdateProfile((prev) => {
      const withoutDup = prev.lockedDates.filter((entry) => entry.date !== isoDate);
      return {
        ...prev,
        lockedDates: [
          ...withoutDup,
          { date: isoDate, label: trimmedLabel, kind: newLockedKind },
        ].sort((a, b) => a.date.localeCompare(b.date)),
      };
    });
    setNewLockedLabel('');
    setLockedError(null);
  };

  const handleRemoveLockedDate = (date: IsoDate): void => {
    onUpdateProfile((prev) => ({
      ...prev,
      lockedDates: prev.lockedDates.filter((entry) => entry.date !== date),
    }));
  };

  const renderScheduleSection = (): ReactNode => (
    <div className="flex flex-col gap-4 pt-2">
      <ChSegmentedControl
        label="Tipo de jornada"
        name="schedule-kind"
        size="sm"
        options={SCHEDULE_KIND_OPTIONS}
        value={profile.schedule.kind}
        onChChange={(event) => {
          if (typeof event.detail === 'string') {
            handleScheduleKindChange(event.detail);
          }
        }}
      />

      {profile.schedule.kind === 'weekly' ? (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {WEEKLY_PRESETS.map((item) => {
              const active =
                profile.schedule.kind === 'weekly' && profile.schedule.preset === item.preset;
              return (
                <button
                  key={item.preset}
                  type="button"
                  aria-pressed={active}
                  onClick={() =>
                    onUpdateProfile((prev) => ({
                      ...prev,
                      schedule: {
                        kind: 'weekly',
                        preset: item.preset,
                        workdays: item.workdays,
                      },
                    }))
                  }
                  className="rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors"
                  style={
                    active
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
                  {item.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold" style={{ color: 'var(--text)' }}>
              Días laborales de la semana
            </span>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Días laborales">
              {WEEKDAY_BUTTONS.map((weekday) => {
                const selected =
                  profile.schedule.kind === 'weekly' &&
                  profile.schedule.workdays.includes(weekday.day);
                return (
                  <button
                    key={weekday.day}
                    type="button"
                    aria-label={weekday.full}
                    aria-pressed={selected}
                    onClick={() => handleToggleWeekday(weekday.day)}
                    className="rounded-md border px-2.5 py-1.5 text-xs font-semibold transition-colors"
                    style={
                      selected
                        ? {
                            backgroundColor: 'var(--accent)',
                            borderColor: 'var(--accent)',
                            color: 'var(--color-accent-text)',
                          }
                        : {
                            backgroundColor: 'var(--surface)',
                            borderColor: 'var(--border)',
                            color: 'var(--text-muted)',
                          }
                    }
                  >
                    {weekday.short}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {SHIFT_PRESETS.map((item) => {
              const active =
                profile.schedule.kind === 'shift' && profile.schedule.preset === item.preset;
              return (
                <button
                  key={item.preset}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    setShiftPresetVersion((v) => v + 1);
                    onUpdateProfile((prev) => ({
                      ...prev,
                      schedule: {
                        kind: 'shift',
                        preset: item.preset,
                        onDays: item.onDays,
                        offDays: item.offDays,
                        anchorDate:
                          prev.schedule.kind === 'shift'
                            ? prev.schedule.anchorDate
                            : (`${prev.year}-01-01` as IsoDate),
                      },
                    }));
                  }}
                  className="rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors"
                  style={
                    active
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
                  Turno {item.label}
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <ChNumberInput
              key={`shift-on-${syncVersion}-${shiftPresetVersion}`}
              label="Días trabajando"
              min={1}
              max={60}
              step={1}
              value={String(profile.schedule.onDays)}
              onChInput={(event) => {
                const raw = event.detail;
                if (typeof raw === 'string' && raw.trim() !== '') {
                  onUpdateProfile((prev) => {
                    if (prev.schedule.kind !== 'shift') {
                      return prev;
                    }
                    return {
                      ...prev,
                      schedule: {
                        ...prev.schedule,
                        preset: 'custom',
                        onDays: clampInt(raw, 1, 60, prev.schedule.onDays),
                      },
                    };
                  });
                }
              }}
              onChChange={(event) => {
                const raw = event.detail;
                if (typeof raw === 'string' && raw.trim() !== '') {
                  onUpdateProfile((prev) => {
                    if (prev.schedule.kind !== 'shift') {
                      return prev;
                    }
                    return {
                      ...prev,
                      schedule: {
                        ...prev.schedule,
                        preset: 'custom',
                        onDays: clampInt(raw, 1, 60, prev.schedule.onDays),
                      },
                    };
                  });
                }
              }}
            />
            <ChNumberInput
              key={`shift-off-${syncVersion}-${shiftPresetVersion}`}
              label="Días de descanso"
              min={1}
              max={60}
              step={1}
              value={String(profile.schedule.offDays)}
              onChInput={(event) => {
                const raw = event.detail;
                if (typeof raw === 'string' && raw.trim() !== '') {
                  onUpdateProfile((prev) => {
                    if (prev.schedule.kind !== 'shift') {
                      return prev;
                    }
                    return {
                      ...prev,
                      schedule: {
                        ...prev.schedule,
                        preset: 'custom',
                        offDays: clampInt(raw, 1, 60, prev.schedule.offDays),
                      },
                    };
                  });
                }
              }}
              onChChange={(event) => {
                const raw = event.detail;
                if (typeof raw === 'string' && raw.trim() !== '') {
                  onUpdateProfile((prev) => {
                    if (prev.schedule.kind !== 'shift') {
                      return prev;
                    }
                    return {
                      ...prev,
                      schedule: {
                        ...prev.schedule,
                        preset: 'custom',
                        offDays: clampInt(raw, 1, 60, prev.schedule.offDays),
                      },
                    };
                  });
                }
              }}
            />
            <ChInput
              label="Inicio del ciclo"
              type="date"
              value={profile.schedule.anchorDate}
              onChChange={(event) => {
                const raw = event.detail;
                if (typeof raw === 'string' && isValidIsoDate(raw)) {
                  onUpdateProfile((prev) => {
                    if (prev.schedule.kind !== 'shift') {
                      return prev;
                    }
                    return {
                      ...prev,
                      schedule: {
                        ...prev.schedule,
                        anchorDate: raw,
                      },
                    };
                  });
                }
              }}
            />
          </div>
        </div>
      )}
    </div>
  );

  const renderVisperasAndRemoteSection = (): ReactNode => (
    <div className="flex flex-col gap-4 pt-2">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <ChSelect
          label="Víspera 17 de septiembre"
          options={VISPERA_OPTIONS}
          value={profile.visperas.sep17}
          hint={
            profile.year === 2027
              ? 'En 2027 ya es feriado nacional (Ley 20.983).'
              : 'Beneficio de empresa para Fiestas Patrias.'
          }
          onChChange={(event) => {
            if (typeof event.detail === 'string' && isVisperaMode(event.detail)) {
              const nextMode = event.detail;
              onUpdateProfile((prev) => ({
                ...prev,
                visperas: { ...prev.visperas, sep17: nextMode },
              }));
            }
          }}
        />
        <ChSelect
          label="Víspera 24 de diciembre"
          options={VISPERA_OPTIONS}
          value={profile.visperas.dec24}
          hint="Nochebuena (normal, medio día o libre)."
          onChChange={(event) => {
            if (typeof event.detail === 'string' && isVisperaMode(event.detail)) {
              const nextMode = event.detail;
              onUpdateProfile((prev) => ({
                ...prev,
                visperas: { ...prev.visperas, dec24: nextMode },
              }));
            }
          }}
        />
        <ChSelect
          label="Víspera 31 de diciembre"
          options={VISPERA_OPTIONS}
          value={profile.visperas.dec31}
          hint="Fin de año (si no aplicas Feriado Bancario)."
          onChChange={(event) => {
            if (typeof event.detail === 'string' && isVisperaMode(event.detail)) {
              const nextMode = event.detail;
              onUpdateProfile((prev) => ({
                ...prev,
                visperas: { ...prev.visperas, dec31: nextMode },
              }));
            }
          }}
        />
      </div>

      <ChDivider />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <ChSelect
          label="Trabajo remoto desde Chile (feriados del cliente)"
          options={REMOTE_PACK_OPTIONS}
          value={profile.remotePack}
          hint="Superpone feriados de EE.UU. para detectar cruces o puentes."
          onChChange={(event) => {
            if (typeof event.detail === 'string' && isRemotePackId(event.detail)) {
              const nextPack = event.detail;
              onUpdateProfile((prev) => ({ ...prev, remotePack: nextPack }));
            }
          }}
        />

        {profile.remotePack !== 'none' ? (
          <ChSelect
            label="Modo de calendario remoto"
            options={REMOTE_MODE_OPTIONS}
            value={profile.remoteOverlayMode}
            hint="Elige qué feriados te liberan la jornada laboral."
            onChChange={(event) => {
              if (typeof event.detail === 'string' && isRemoteOverlayMode(event.detail)) {
                const nextMode = event.detail;
                onUpdateProfile((prev) => ({ ...prev, remoteOverlayMode: nextMode }));
              }
            }}
          />
        ) : null}
      </div>
    </div>
  );

  const renderRulesAndLockedSection = (): ReactNode => (
    <div className="flex flex-col gap-4 pt-2">
      <ChSwitch
        label="Exigir bloque continuo de 10 días hábiles legales (Art. 70 Código del Trabajo)"
        hint="Reserva al menos un bloque ininterrumpido de 10 días hábiles con feriado legal y optimiza el saldo restante."
        checked={profile.enforceArt70}
        onChChange={(event) => {
          onUpdateProfile((prev) => ({ ...prev, enforceArt70: Boolean(event.detail) }));
        }}
      />

      <ChDivider />

      <div className="flex flex-col gap-2">
        <span className="text-xs font-semibold" style={{ color: 'var(--text)' }}>
          Meses bloqueados (excluir de sugerencias automáticas)
        </span>
        <div
          className="grid grid-cols-3 gap-1.5 sm:grid-cols-6"
          role="group"
          aria-label="Meses bloqueados"
        >
          {MONTH_NAMES_ES.map((monthName, idx) => {
            const monthNum = idx + 1;
            const blocked = profile.blackoutMonths.includes(monthNum);
            return (
              <button
                key={monthNum}
                type="button"
                aria-pressed={blocked}
                onClick={() => handleToggleBlackoutMonth(monthNum)}
                className="rounded-md border px-2 py-1.5 text-xs font-semibold transition-colors"
                style={
                  blocked
                    ? {
                        backgroundColor: 'var(--color-status-warning-background)',
                        borderColor: 'var(--color-status-warning)',
                        color: 'var(--color-status-warning)',
                      }
                    : {
                        backgroundColor: 'var(--surface)',
                        borderColor: 'var(--border)',
                        color: 'var(--text-muted)',
                      }
                }
              >
                {monthName.slice(0, 3)}
              </button>
            );
          })}
        </div>
      </div>

      <ChDivider />

      <div className="flex flex-col gap-3">
        <div>
          <span className="text-xs font-semibold" style={{ color: 'var(--text)' }}>
            Fechas fijas personales o días libres de empresa
          </span>
          <p className="mt-0.5 text-xs" style={{ color: 'var(--text-muted)' }}>
            Agrega cumpleaños, viajes ya comprometidos o días administrativos/regalo de tu empresa.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <ChInput
            label="Fecha"
            type="date"
            value={newLockedDate}
            onChChange={(event) => {
              if (typeof event.detail === 'string') {
                setNewLockedDateInput(event.detail);
              }
            }}
            onChInput={(event) => {
              if (typeof event.detail === 'string') {
                setNewLockedDateInput(event.detail);
              }
            }}
          />
          <ChInput
            label="Motivo"
            placeholder="Ej. Cumpleaños o cierre empresa"
            value={newLockedLabel}
            onChInput={(event) => {
              if (typeof event.detail === 'string') {
                setNewLockedLabel(event.detail);
              }
            }}
            onChChange={(event) => {
              if (typeof event.detail === 'string') {
                setNewLockedLabel(event.detail);
              }
            }}
          />
          <ChSelect
            label="Tipo de fecha"
            options={LOCKED_KIND_OPTIONS}
            value={newLockedKind}
            onChChange={(event) => {
              if (event.detail === 'company-off' || event.detail === 'personal-pto') {
                setNewLockedKind(event.detail);
              }
            }}
          />
        </div>

        {lockedError ? (
          <p
            role="alert"
            className="text-xs font-medium"
            style={{ color: 'var(--color-status-warning)' }}
          >
            {lockedError}
          </p>
        ) : null}

        <div>
          <ChButton variant="secondary" size="sm" onChClick={handleAddLockedDate}>
            Agregar fecha fija
          </ChButton>
        </div>

        {profile.lockedDates.length > 0 ? (
          <ul className="flex flex-col gap-2" aria-label="Fechas fijas agregadas">
            {profile.lockedDates.map((entry) => (
              <li
                key={entry.date}
                className="flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2 text-xs"
                style={{
                  borderColor: 'var(--border)',
                  backgroundColor: 'var(--surface)',
                }}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono font-semibold" style={{ color: 'var(--text)' }}>
                    {entry.date}
                  </span>
                  <span style={{ color: 'var(--text)' }}>{entry.label}</span>
                  <ChBadge variant={entry.kind === 'company-off' ? 'positive' : 'default'}>
                    {entry.kind === 'company-off' ? 'Libre empresa' : 'Vacación fija'}
                  </ChBadge>
                </div>
                <ChButton
                  variant="ghost"
                  size="sm"
                  onChClick={() => handleRemoveLockedDate(entry.date)}
                >
                  Quitar
                </ChButton>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </div>
  );

  const activeAdvancedCount =
    (profile.schedule.kind === 'shift' || profile.schedule.preset !== 'lv' ? 1 : 0) +
    (profile.visperas.sep17 !== 'normal' ||
    profile.visperas.dec24 !== 'normal' ||
    profile.visperas.dec31 !== 'normal'
      ? 1
      : 0) +
    (profile.remotePack !== 'none' ? 1 : 0) +
    (profile.enforceArt70 ? 1 : 0) +
    (profile.blackoutMonths.length > 0 ? 1 : 0) +
    (profile.lockedDates.length > 0 ? 1 : 0);

  return (
    <section aria-labelledby="customization-heading" className="flex flex-col gap-4">
      <ChCard>
        <div className="flex flex-col gap-5 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 id="customization-heading" className="text-lg font-bold sm:text-xl">
                Configura tu bolsa de días y perfil
              </h2>
              <p className="mt-0.5 text-xs sm:text-sm" style={{ color: 'var(--text-muted)' }}>
                Ajusta tus vacaciones legales, administrativos, región y feriados especiales.
              </p>
            </div>
            <div className="flex items-center gap-2">
              {activeAdvancedCount > 0 ? (
                <ChBadge variant="positive">
                  {activeAdvancedCount}{' '}
                  {activeAdvancedCount === 1 ? 'ajuste avanzado' : 'ajustes avanzados'}
                </ChBadge>
              ) : null}
              <div className="sm:hidden">
                <ChButton variant="secondary" size="sm" onChClick={() => setDrawerOpen(true)}>
                  Opciones avanzadas
                </ChButton>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <ChNumberInput
              key={`legal-days-${syncVersion}`}
              label="Vacaciones legales (días hábiles)"
              name="legal-days"
              data-testid="input-legal-days"
              min={0}
              max={40}
              step={1}
              value={String(profile.legalDays)}
              hint="0 a 40 (incluye progresivos o saldo)"
              onChInput={(event) => {
                if (typeof event.detail === 'string') {
                  handleLegalDays(event.detail);
                }
              }}
              onChChange={(event) => {
                if (typeof event.detail === 'string') {
                  handleLegalDays(event.detail);
                }
              }}
            />

            <ChNumberInput
              key={`admin-days-${syncVersion}`}
              label="Días administrativos"
              name="admin-days"
              data-testid="input-admin-days"
              min={0}
              max={10}
              step={1}
              value={String(profile.adminDays)}
              hint="0 a 10 · priorizados en puentes de 1 día"
              onChInput={(event) => {
                if (typeof event.detail === 'string') {
                  handleAdminDays(event.detail);
                }
              }}
              onChChange={(event) => {
                if (typeof event.detail === 'string') {
                  handleAdminDays(event.detail);
                }
              }}
            />

            <ChSelect
              label="Modo de optimización"
              name="optimization-mode"
              data-testid="select-mode"
              options={OPTIMIZATION_OPTIONS}
              value={profile.optimizationMode}
              onChChange={(event) => {
                if (typeof event.detail === 'string' && isOptimizationMode(event.detail)) {
                  onModeChange(event.detail);
                }
              }}
            />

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
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <ChSwitch
              label="Incluir Feriado Bancario (31 de diciembre)"
              name="include-bank-holiday"
              data-testid="switch-bank-holiday"
              checked={profile.includeBankHoliday}
              hint="Aplica a trabajadores del sector bancario (Ley General de Bancos Art. 38)."
              onChChange={(event) => {
                onUpdateProfile((prev) => ({
                  ...prev,
                  includeBankHoliday: Boolean(event.detail),
                }));
              }}
            />
          </div>

          <div className="hidden sm:block">
            <ChAccordion
              items={ACCORDION_ITEMS}
              value={openAccordion}
              onChChange={(event) => {
                setOpenAccordion(typeof event.detail === 'string' ? event.detail : undefined);
              }}
            >
              <div slot="panel-schedule">{renderScheduleSection()}</div>
              <div slot="panel-visperas-remote">{renderVisperasAndRemoteSection()}</div>
              <div slot="panel-rules-locked">{renderRulesAndLockedSection()}</div>
            </ChAccordion>
          </div>
        </div>
      </ChCard>

      <ChDrawer
        open={drawerOpen}
        side="end"
        label="Opciones avanzadas de personalización"
        closeLabel="Cerrar opciones avanzadas"
        onChClose={() => setDrawerOpen(false)}
      >
        <div slot="header">
          <h3 className="text-lg font-bold" style={{ color: 'var(--text)' }}>
            Opciones avanzadas
          </h3>
        </div>
        <div className="flex flex-col gap-6 pb-4">
          <section>
            <h4 className="mb-2 text-sm font-bold" style={{ color: 'var(--text)' }}>
              Jornada laboral y turnos
            </h4>
            {renderScheduleSection()}
          </section>
          <ChDivider />
          <section>
            <h4 className="mb-2 text-sm font-bold" style={{ color: 'var(--text)' }}>
              Vísperas y feriados remotos
            </h4>
            {renderVisperasAndRemoteSection()}
          </section>
          <ChDivider />
          <section>
            <h4 className="mb-2 text-sm font-bold" style={{ color: 'var(--text)' }}>
              Art. 70, bloqueos y fechas fijas
            </h4>
            {renderRulesAndLockedSection()}
          </section>
        </div>
        <div slot="footer">
          <ChButton variant="primary" size="sm" onChClick={() => setDrawerOpen(false)}>
            Listo
          </ChButton>
        </div>
      </ChDrawer>
    </section>
  );
}
