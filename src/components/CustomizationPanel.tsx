'use client';

import { useState, type ReactNode } from 'react';
import {
  ChAccordion,
  ChBadge,
  ChButton,
  ChDivider,
  ChDrawer,
  ChInput,
  ChSegmentedControl,
  ChSelect,
  ChSwitch,
} from '@devschile/chucao/react';
import { MONTH_NAMES_ES } from '@/engine';
import { countActiveAdvancedSettings } from '@/lib/quick-profiles';
import {
  isValidIsoDate,
  type IsoDate,
  type IsoWeekday,
  type LockedDateEntry,
  type OptimizationMode,
  type PlannerProfile,
  type RemoteOverlayMode,
  type RemotePackId,
  type ResolvedDay,
  type SchedulePreset,
  type ShiftPreset,
  type VisperaMode,
} from '@/types';
import { DaysNumberInput } from './DaysNumberInput';

export interface CustomizationPanelProps {
  profile: PlannerProfile;
  drawerOpen: boolean;
  daysByDate?: ReadonlyMap<IsoDate, ResolvedDay>;
  onDrawerOpenChange: (open: boolean) => void;
  onUpdateProfile: (updater: (prev: PlannerProfile) => PlannerProfile) => void;
  onModeChange: (mode: OptimizationMode) => void;
}

type SectionLayout = 'drawer' | 'accordion';

const OPTIMIZATION_OPTIONS: Array<{ label: string; value: OptimizationMode }> = [
  { label: 'Máximo multiplicador (exprimir al máximo)', value: 'max-multiplier' },
  { label: 'Vacaciones maxxing (todo de corrido)', value: 'vacaciones-maxxing' },
  { label: 'Solo sánguches puros (1 día → 4 días)', value: 'pure-sandwiches' },
  { label: 'Recarga distribuida (escapadas todo el año)', value: 'distributed' },
];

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
  { label: 'Feriados de EE.UU. libres', value: 'observe-client' },
  { label: 'Destacar cruces y puentes', value: 'highlight-overlaps' },
];

const LOCKED_KIND_OPTIONS: Array<{ label: string; value: LockedDateEntry['kind'] }> = [
  { label: 'Libre de empresa', value: 'company-off' },
  { label: 'Vacación personal fija', value: 'personal-pto' },
];

const ACCORDION_ITEMS = [
  { value: 'display', title: 'Visualización' },
  { value: 'schedule', title: 'Jornada laboral y turnos rotativos' },
  { value: 'visperas-remote', title: 'Vísperas y feriados remotos (desde Chile)' },
  { value: 'rules-locked', title: 'Art. 70, meses bloqueados y fechas fijas' },
];

const ACCORDION_ITEM_VALUES = new Set(ACCORDION_ITEMS.map((item) => item.value));

function isOptimizationMode(value: string): value is OptimizationMode {
  return (
    value === 'max-multiplier' ||
    value === 'pure-sandwiches' ||
    value === 'distributed' ||
    value === 'vacaciones-maxxing'
  );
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

export function CustomizationPanel({
  profile,
  drawerOpen,
  daysByDate,
  onDrawerOpenChange,
  onUpdateProfile,
  onModeChange,
}: CustomizationPanelProps): ReactNode {
  const [openAccordion, setOpenAccordion] = useState<string | undefined>(undefined);
  const [simpleOpen, setSimpleOpen] = useState(false);

  const [lockedDateDraft, setLockedDateDraft] = useState<Record<SectionLayout, string>>({
    drawer: '',
    accordion: '',
  });
  const [newLockedLabel, setNewLockedLabel] = useState<string>('');
  const [newLockedKind, setNewLockedKind] = useState<LockedDateEntry['kind']>('company-off');

  const [lockedError, setLockedError] = useState<Record<SectionLayout, string | null>>({
    drawer: null,
    accordion: null,
  });
  const [lockedNotice, setLockedNotice] = useState<Record<SectionLayout, string | null>>({
    drawer: null,
    accordion: null,
  });
  const [shiftAnchorError, setShiftAnchorError] = useState<Record<SectionLayout, string | null>>({
    drawer: null,
    accordion: null,
  });

  const yearMin = `${profile.year}-01-01`;
  const yearMax = `${profile.year}-12-31`;

  const setLayoutLockedError = (layout: SectionLayout, message: string | null): void => {
    setLockedError((prev) => ({ ...prev, [layout]: message }));
  };

  const setLayoutLockedNotice = (layout: SectionLayout, message: string | null): void => {
    setLockedNotice((prev) => ({ ...prev, [layout]: message }));
  };

  const handleLockedDateInput = (layout: SectionLayout, value: string): void => {
    setLockedDateDraft((prev) => ({ ...prev, [layout]: value }));
    if (lockedError[layout] !== null) {
      setLayoutLockedError(layout, null);
    }
    if (lockedNotice[layout] !== null) {
      setLayoutLockedNotice(layout, null);
    }
  };

  const handleAccordionChange = (next: unknown): void => {
    if (typeof next === 'string' && ACCORDION_ITEM_VALUES.has(next)) {
      setOpenAccordion(next);
      return;
    }
    if (next === undefined || next === null || next === '') {
      setOpenAccordion(undefined);
    }
  };

  const handleScheduleKindChange = (kind: string): void => {
    if (kind === 'weekly') {
      onUpdateProfile((prev) => ({
        ...prev,
        schedule: { kind: 'weekly', preset: 'lv', workdays: [1, 2, 3, 4, 5] },
      }));
    } else if (kind === 'shift') {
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

  const handleAddLockedDate = (layout: SectionLayout): void => {
    const trimmedLabel = newLockedLabel.trim();
    const rawDate = lockedDateDraft[layout].trim();
    if (rawDate.length === 0) {
      setLayoutLockedError(
        layout,
        `Elige una fecha antes de agregar (entre ${yearMin} y ${yearMax}).`,
      );
      setLayoutLockedNotice(layout, null);
      return;
    }
    if (!isValidIsoDate(rawDate)) {
      setLayoutLockedError(layout, 'La fecha no es válida. Usa el selector de fecha.');
      setLayoutLockedNotice(layout, null);
      return;
    }
    if (!rawDate.startsWith(`${profile.year}-`)) {
      setLayoutLockedError(layout, `La fecha debe estar dentro de ${profile.year}.`);
      setLayoutLockedNotice(layout, null);
      return;
    }
    if (trimmedLabel.length === 0 || trimmedLabel.length > 80) {
      setLayoutLockedError(layout, 'Escribe un motivo breve (entre 1 y 80 caracteres).');
      setLayoutLockedNotice(layout, null);
      return;
    }
    if (profile.lockedDates.length >= 50) {
      setLayoutLockedError(layout, 'Puedes agregar un máximo de 50 fechas fijas.');
      setLayoutLockedNotice(layout, null);
      return;
    }
    const isoDate = rawDate;
    const replacedExisting = profile.lockedDates.some((entry) => entry.date === isoDate);
    const resolvedDay = daysByDate?.get(isoDate);
    const isAlreadyFree = Boolean(resolvedDay && resolvedDay.isFree && !resolvedDay.isPto);

    onUpdateProfile((prev) => {
      const withoutDup = prev.lockedDates.filter((entry) => entry.date !== isoDate);
      const nextOverrides = { ...prev.manualOverrides };
      delete nextOverrides[isoDate];
      return {
        ...prev,
        manualOverrides: nextOverrides,
        lockedDates: [
          ...withoutDup,
          { date: isoDate, label: trimmedLabel, kind: newLockedKind },
        ].sort((a, b) => a.date.localeCompare(b.date)),
      };
    });
    setLockedDateDraft((prev) => ({ ...prev, [layout]: '' }));
    setNewLockedLabel('');
    setLayoutLockedError(layout, null);

    if (replacedExisting && isAlreadyFree) {
      setLayoutLockedNotice(
        layout,
        'Se reemplazó la fecha fija anterior. Nota: ese día ya es feriado o descanso en tu jornada.',
      );
    } else if (replacedExisting) {
      setLayoutLockedNotice(layout, 'Se reemplazó la fecha fija existente para ese día.');
    } else if (isAlreadyFree) {
      setLayoutLockedNotice(
        layout,
        'Fecha agregada. Nota: ese día ya es feriado o descanso en tu jornada.',
      );
    } else {
      setLayoutLockedNotice(layout, null);
    }
  };

  const handleRemoveLockedDate = (date: IsoDate): void => {
    onUpdateProfile((prev) => ({
      ...prev,
      lockedDates: prev.lockedDates.filter((entry) => entry.date !== date),
    }));
  };

  const renderScheduleSection = (layout: SectionLayout): ReactNode => (
    <div className="flex flex-col gap-4 pt-2">
      <ChSegmentedControl
        label="Tipo de jornada"
        name={`schedule-kind-${layout}`}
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

          <div
            data-testid={`shift-inputs-grid-${layout}`}
            className={
              layout === 'drawer'
                ? 'grid grid-cols-1 gap-3'
                : 'grid grid-cols-1 gap-3 md:grid-cols-3'
            }
          >
            <DaysNumberInput
              label="Días trabajando"
              name={`shift-on-days-${layout}`}
              data-testid={`input-shift-on-${layout}`}
              min={1}
              max={60}
              value={profile.schedule.onDays}
              onValueChange={(nextValue) => {
                onUpdateProfile((prev) => {
                  if (prev.schedule.kind !== 'shift') {
                    return prev;
                  }
                  return {
                    ...prev,
                    schedule: {
                      ...prev.schedule,
                      preset: 'custom',
                      onDays: nextValue,
                    },
                  };
                });
              }}
            />
            <DaysNumberInput
              label="Días de descanso"
              name={`shift-off-days-${layout}`}
              data-testid={`input-shift-off-${layout}`}
              min={1}
              max={60}
              value={profile.schedule.offDays}
              onValueChange={(nextValue) => {
                onUpdateProfile((prev) => {
                  if (prev.schedule.kind !== 'shift') {
                    return prev;
                  }
                  return {
                    ...prev,
                    schedule: {
                      ...prev.schedule,
                      preset: 'custom',
                      offDays: nextValue,
                    },
                  };
                });
              }}
            />
            <div>
              <ChInput
                label="Inicio del ciclo"
                type="date"
                value={profile.schedule.anchorDate}
                hint={`Referencia del ciclo (${profile.year}-01-01 a ${profile.year}-12-31).`}
                onChChange={(event) => {
                  const raw = event.detail;
                  if (typeof raw !== 'string' || !isValidIsoDate(raw)) {
                    setShiftAnchorError((prev) => ({
                      ...prev,
                      [layout]: 'Ingresa una fecha válida en formato AAAA-MM-DD.',
                    }));
                    return;
                  }
                  setShiftAnchorError((prev) => ({ ...prev, [layout]: null }));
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
                }}
              />
              {shiftAnchorError[layout] ? (
                <p
                  role="alert"
                  className="mt-1 text-xs font-medium"
                  style={{ color: 'var(--color-status-warning)' }}
                  data-testid={`shift-anchor-error-${layout}`}
                >
                  {shiftAnchorError[layout]}
                </p>
              ) : null}
            </div>
          </div>
        </div>
      )}
    </div>
  );

  const renderVisperasAndRemoteSection = (layout: SectionLayout): ReactNode => (
    <div className="flex flex-col gap-4 pt-2">
      <div
        data-testid={`visperas-grid-${layout}`}
        className={
          layout === 'drawer' ? 'grid grid-cols-1 gap-3' : 'grid grid-cols-1 gap-3 lg:grid-cols-3'
        }
      >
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

      <div
        data-testid={`remote-grid-${layout}`}
        className={
          layout === 'drawer' || profile.remotePack === 'none'
            ? 'grid grid-cols-1 gap-3'
            : 'grid grid-cols-1 gap-3 md:grid-cols-2'
        }
      >
        <ChSelect
          label="Trabajo remoto desde Chile (feriados del cliente)"
          options={REMOTE_PACK_OPTIONS}
          value={profile.remotePack}
          hint="Superpone feriados de EE.UU.; con «Feriados de EE.UU. libres» esos días no se trabajan."
          onChChange={(event) => {
            if (typeof event.detail === 'string' && isRemotePackId(event.detail)) {
              const nextPack = event.detail;
              onUpdateProfile((prev) => ({
                ...prev,
                remotePack: nextPack,
                ...(nextPack === 'us' && prev.remoteOverlayMode === 'observe-cl'
                  ? { remoteOverlayMode: 'observe-client' as const }
                  : {}),
              }));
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

  const renderRulesAndLockedSection = (layout: SectionLayout): ReactNode => (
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
          data-testid={`blackout-grid-${layout}`}
          className={
            layout === 'drawer'
              ? 'grid grid-cols-3 gap-1.5'
              : 'grid grid-cols-3 gap-1.5 sm:grid-cols-6'
          }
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
                aria-label={monthName}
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

        <div
          data-testid={`locked-date-grid-${layout}`}
          className={
            layout === 'drawer' ? 'grid grid-cols-1 gap-3' : 'grid grid-cols-1 gap-3 lg:grid-cols-3'
          }
        >
          <ChInput
            label="Fecha"
            type="date"
            value={lockedDateDraft[layout]}
            hint={`Dentro de ${profile.year} (${yearMin} a ${yearMax})`}
            onChChange={(event) => {
              if (typeof event.detail === 'string') {
                handleLockedDateInput(layout, event.detail);
              }
            }}
            onChInput={(event) => {
              if (typeof event.detail === 'string') {
                handleLockedDateInput(layout, event.detail);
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

        {lockedError[layout] ? (
          <p
            role="alert"
            className="text-xs font-medium"
            style={{ color: 'var(--color-status-warning)' }}
          >
            {lockedError[layout]}
          </p>
        ) : null}

        {lockedNotice[layout] ? (
          <p role="status" className="text-xs font-medium" style={{ color: 'var(--accent)' }}>
            {lockedNotice[layout]}
          </p>
        ) : null}

        <div>
          <ChButton variant="secondary" size="sm" onChClick={() => handleAddLockedDate(layout)}>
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

  const activeAdvancedCount = countActiveAdvancedSettings(profile);

  return (
    <section aria-labelledby="customization-heading" className="flex flex-col gap-4">
      <div
        className="ch-panel flex flex-col gap-4 overflow-hidden p-0"
        data-testid="customization-panel"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5">
          <div className="min-w-0">
            <h2 id="customization-heading" className="text-lg font-bold sm:text-xl">
              Ajustes finos y reglas avanzadas
            </h2>
            <p className="mt-0.5 text-xs sm:text-sm" style={{ color: 'var(--text-muted)' }}>
              Cambia el modo de optimización, suma días administrativos o configura reglas
              especiales.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {activeAdvancedCount > 0 ? (
              <ChBadge variant="positive">
                {activeAdvancedCount}{' '}
                {activeAdvancedCount === 1 ? 'ajuste avanzado' : 'ajustes avanzados'}
              </ChBadge>
            ) : null}
            <button
              type="button"
              data-testid="customization-toggle"
              aria-expanded={simpleOpen}
              aria-controls="customization-simple-controls"
              onClick={() => setSimpleOpen((prev) => !prev)}
              className="inline-flex items-center gap-1 rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors"
              style={{
                backgroundColor: 'var(--surface)',
                borderColor: 'var(--border)',
                color: 'var(--text)',
              }}
            >
              <span>{simpleOpen ? 'Ocultar ajustes' : 'Abrir ajustes'}</span>
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                width="14"
                height="14"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                style={{
                  transform: simpleOpen ? 'rotate(180deg)' : 'rotate(0deg)',
                  transition: 'transform var(--duration-fast) var(--easing-default)',
                }}
              >
                <path d="m6 9 6 6 6-6" />
              </svg>
            </button>
            <ChButton variant="secondary" size="sm" onChClick={() => onDrawerOpenChange(true)}>
              Opciones avanzadas
            </ChButton>
          </div>
        </div>

        <div
          className="grid grid-cols-1 gap-4 border-t px-4 pb-4 pt-4 sm:px-5 sm:pb-5 md:grid-cols-[minmax(0,1.6fr)_minmax(0,0.8fr)]"
          style={{ borderColor: 'var(--border)' }}
        >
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

          <DaysNumberInput
            label="Días administrativos"
            name="admin-days"
            data-testid="input-admin-days"
            min={0}
            max={10}
            value={profile.adminDays}
            hint="0 a 10 · priorizados en puentes de 1 día"
            maxMessage="Máximo 10 días administrativos. Se ajustó a 10."
            minMessage="Mínimo 0 días administrativos. Se ajustó a 0."
            invalidMessage="Ingresa un número entero entre 0 y 10."
            onValueChange={(nextValue) => {
              onUpdateProfile((prev) => ({ ...prev, adminDays: nextValue }));
            }}
          />
        </div>

        {simpleOpen ? (
          <div
            id="customization-simple-controls"
            data-testid="customization-simple-controls"
            className="flex flex-col gap-4 border-t px-4 pb-4 pt-4 sm:px-5 sm:pb-5"
            style={{ borderColor: 'var(--border)' }}
          >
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
                data-testid="customization-accordion"
                items={ACCORDION_ITEMS}
                value={openAccordion}
                onChChange={(event) => {
                  if (event.target !== event.currentTarget) {
                    return;
                  }
                  handleAccordionChange(event.detail);
                }}
              >
                <div slot="panel-display">
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <ChSwitch
                      label="Mostrar multiplicador"
                      name="show-multiplier"
                      data-testid="switch-show-multiplier"
                      checked={profile.showMultiplier}
                      hint="Muestra el indicador «multiplicador» (días libres por día pedido) en las tarjetas y el resumen."
                      onChChange={(event) => {
                        onUpdateProfile((prev) => ({
                          ...prev,
                          showMultiplier: Boolean(event.detail),
                        }));
                      }}
                    />
                  </div>
                </div>
                <div slot="panel-schedule">{renderScheduleSection('accordion')}</div>
                <div slot="panel-visperas-remote">
                  {renderVisperasAndRemoteSection('accordion')}
                </div>
                <div slot="panel-rules-locked">{renderRulesAndLockedSection('accordion')}</div>
              </ChAccordion>
            </div>
          </div>
        ) : null}
      </div>

      <ChDrawer
        open={drawerOpen}
        side="end"
        label="Opciones avanzadas de personalización"
        closeLabel="Cerrar opciones avanzadas"
        onChClose={() => onDrawerOpenChange(false)}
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
            {renderScheduleSection('drawer')}
          </section>
          <ChDivider />
          <section>
            <h4 className="mb-2 text-sm font-bold" style={{ color: 'var(--text)' }}>
              Vísperas y feriados remotos
            </h4>
            {renderVisperasAndRemoteSection('drawer')}
          </section>
          <ChDivider />
          <section>
            <h4 className="mb-2 text-sm font-bold" style={{ color: 'var(--text)' }}>
              Art. 70, bloqueos y fechas fijas
            </h4>
            {renderRulesAndLockedSection('drawer')}
          </section>
        </div>
        <div slot="footer">
          <ChButton variant="primary" size="sm" onChClick={() => onDrawerOpenChange(false)}>
            Listo
          </ChButton>
        </div>
      </ChDrawer>
    </section>
  );
}
