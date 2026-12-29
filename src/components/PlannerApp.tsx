'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentRef,
  type ReactNode,
} from 'react';
import { defineCustomElement as defineChToast } from '@devschile/chucao/ch-toast';
import { ChBadge, ChTimeline, ChToastRegion } from '@devschile/chucao/react';
import { getHolidayDataset, getRemoteOverlayDataset } from '@/data/holidays';
import {
  addDays,
  clearStoredProfile,
  decodePlanFromHash,
  encodePlanToHash,
  formatDateEsCL,
  formatMultiplierEs,
  formatNumberEs,
  generateIcs,
  generatePtoRequestText,
  loadStoredProfile,
  optimizePlan,
  saveStoredProfile,
} from '@/engine';
import { initAnalytics, trackEvent } from '@/lib/analytics';
import { captureError, initMonitoring } from '@/lib/monitoring';
import { countActiveAdvancedSettings } from '@/lib/quick-profiles';
import {
  DEFAULT_PLANNER_PROFILE,
  type IsoDate,
  type OptimizationMode,
  type PlannerProfile,
  type ResolvedDay,
  type SandwichOpportunity,
  type SupportedYear,
} from '@/types';
import { CustomizationPanel } from './CustomizationPanel';
import { ExportBar } from './ExportBar';
import { HeroKpiBar } from './HeroKpiBar';
import { PlanNotices } from './PlanNotices';
import { SiteTopBar } from './SiteTopBar';
import { TopSandwiches } from './TopSandwiches';
import { VacacionesMaxxingPanel } from './VacacionesMaxxingPanel';
import { YearCalendar, type CalendarFilter } from './YearCalendar';

export interface PlannerAppProps {
  year: SupportedYear;
}

type ToastVariant = 'default' | 'positive' | 'warning';
type ThemeMode = 'dark' | 'light';

interface ChToastElementLike extends HTMLElement {
  variant: ToastVariant;
  dismissLabel: string;
}

const MAX_ACTIVE_TOASTS = 3;
const THEME_STORAGE_KEY = 'sanguche:theme';

function formatDaysShort(value: number): string {
  return `${formatNumberEs(value)} ${value === 1 ? 'día hábil' : 'días hábiles'}`;
}

function sameProfile(a: PlannerProfile, b: PlannerProfile): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function applyDocumentTheme(nextTheme: ThemeMode): void {
  if (typeof document === 'undefined') {
    return;
  }
  if (nextTheme === 'light') {
    document.documentElement.setAttribute('data-theme', 'light');
  } else {
    document.documentElement.removeAttribute('data-theme');
  }
}

function readStoredTheme(): ThemeMode | null {
  if (typeof window === 'undefined') {
    return null;
  }
  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    return raw === 'dark' || raw === 'light' ? raw : null;
  } catch {
    return null;
  }
}

function writeStoredTheme(nextTheme: ThemeMode): void {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
  } catch {
    // Ignore storage errors in restricted browsing modes.
  }
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.clipboard?.writeText) {
    return false;
  }
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export function PlannerApp({ year }: PlannerAppProps): ReactNode {
  const [profile, setProfile] = useState<PlannerProfile>(() => DEFAULT_PLANNER_PROFILE(year));
  const [theme, setTheme] = useState<ThemeMode>('light');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [highlightedMonth, setHighlightedMonth] = useState<number | null>(null);
  const [calendarFilter, setCalendarFilter] = useState<CalendarFilter>('all');
  const hasHydratedRef = useRef(false);
  const skipNextPersistRef = useRef(false);
  const pendingSharedRef = useRef<PlannerProfile | null>(null);
  const profileRef = useRef<PlannerProfile>(profile);
  const highlightTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scrollRafRef = useRef<number | null>(null);
  const toastRegionRef = useRef<ComponentRef<typeof ChToastRegion>>(null);

  useEffect(() => {
    profileRef.current = profile;
  }, [profile]);

  const pushToast = useCallback(
    (
      message: string,
      variant: ToastVariant = 'positive',
      action?: { label: string; onClick: () => void },
    ): void => {
      if (typeof document === 'undefined') {
        return;
      }
      const region = toastRegionRef.current;
      if (!region) {
        return;
      }

      defineChToast();

      while (region.children.length >= MAX_ACTIVE_TOASTS) {
        region.firstElementChild?.remove();
      }

      const toast = document.createElement('ch-toast') as ChToastElementLike;
      toast.variant = variant;
      toast.setAttribute('variant', variant);
      toast.dismissLabel = 'Cerrar notificación';
      toast.setAttribute('dismiss-label', 'Cerrar notificación');
      toast.textContent = message;
      if (action) {
        const actionButton = document.createElement('button');
        actionButton.type = 'button';
        actionButton.textContent = action.label;
        actionButton.style.cssText =
          'margin-left:0.75rem;padding:0;border:0;background:none;color:inherit;font:inherit;font-weight:600;text-decoration:underline;cursor:pointer;';
        actionButton.addEventListener('click', () => {
          action.onClick();
          toast.remove();
        });
        toast.appendChild(actionButton);
      }
      region.appendChild(toast);
    },
    [],
  );

  const applyOrPromptSharedHash = useCallback(
    (hash: string, source: 'mount' | 'hashchange'): void => {
      if (!hash.startsWith('#plan=')) {
        return;
      }
      const decoded = decodePlanFromHash(hash, year);
      if (decoded.ok) {
        const stored = loadStoredProfile(year);
        let existing: PlannerProfile | null = stored;
        if (source === 'hashchange' && existing === null) {
          existing = profileRef.current;
        }
        const shouldConfirm =
          source === 'mount'
            ? Boolean(stored && !sameProfile(stored, decoded.profile))
            : existing !== null &&
              !sameProfile(existing, decoded.profile) &&
              !sameProfile(existing, DEFAULT_PLANNER_PROFILE(year));
        if (shouldConfirm) {
          if (source === 'mount' && stored) {
            setProfile(stored);
          }
          pendingSharedRef.current = decoded.profile;
          pushToast(
            'Llegaste por un enlace compartido que reemplazaría tu plan guardado.',
            'warning',
            {
              label: 'Cargar enlace',
              onClick: () => {
                const shared = pendingSharedRef.current;
                pendingSharedRef.current = null;
                if (shared) {
                  setProfile(shared);
                  pushToast('Plan cargado desde el enlace compartido.', 'default');
                }
              },
            },
          );
        } else {
          setProfile(decoded.profile);
          pushToast('Plan cargado desde el enlace compartido.', 'default');
        }
      } else {
        if (source === 'mount') {
          const stored = loadStoredProfile(year);
          setProfile(stored ?? DEFAULT_PLANNER_PROFILE(year));
        }
        if (decoded.error === 'year_mismatch' && decoded.decodedYear) {
          pushToast(
            `El enlace corresponde a ${decoded.decodedYear}; mostramos tu plan de ${year}.`,
            'warning',
          );
        } else {
          pushToast('El enlace compartido no es válido; cargamos tu plan local.', 'warning');
        }
      }
    },
    [year, pushToast],
  );

  useEffect(() => {
    defineChToast();
    initMonitoring();
    initAnalytics();

    if (typeof window === 'undefined') {
      return;
    }

    let cancelled = false;
    const hash = window.location.hash;
    const storedTheme = readStoredTheme();

    queueMicrotask(() => {
      if (cancelled) {
        return;
      }

      if (storedTheme) {
        setTheme(storedTheme);
        applyDocumentTheme(storedTheme);
      } else {
        applyDocumentTheme('light');
      }

      let shouldPersistEarlyEdit = false;
      if (hash.startsWith('#plan=')) {
        applyOrPromptSharedHash(hash, 'mount');
      } else {
        const stored = loadStoredProfile(year);
        if (stored) {
          setProfile(stored);
        } else {
          shouldPersistEarlyEdit = !sameProfile(profileRef.current, DEFAULT_PLANNER_PROFILE(year));
          setProfile((prev) => (prev.year === year ? prev : DEFAULT_PLANNER_PROFILE(year)));
        }
      }

      hasHydratedRef.current = true;
      if (shouldPersistEarlyEdit) {
        saveStoredProfile(profileRef.current);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [year, applyOrPromptSharedHash]);

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current !== null) {
        clearTimeout(highlightTimerRef.current);
      }
      if (scrollRafRef.current !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(scrollRafRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }
    const handleHashChange = (): void => {
      applyOrPromptSharedHash(window.location.hash, 'hashchange');
    };
    window.addEventListener('hashchange', handleHashChange);
    return () => {
      window.removeEventListener('hashchange', handleHashChange);
    };
  }, [applyOrPromptSharedHash]);

  useEffect(() => {
    if (!hasHydratedRef.current) {
      return;
    }
    if (skipNextPersistRef.current) {
      skipNextPersistRef.current = false;
      return;
    }
    saveStoredProfile(profile);
  }, [profile]);

  const holidayDataset = useMemo(() => getHolidayDataset(year), [year]);
  const remoteOverlay = useMemo(
    () => getRemoteOverlayDataset(year, profile.remotePack),
    [year, profile.remotePack],
  );

  const plan = useMemo(
    () => optimizePlan(profile, holidayDataset, remoteOverlay),
    [profile, holidayDataset, remoteOverlay],
  );

  const daysByDate = useMemo(() => {
    const map = new Map<IsoDate, ResolvedDay>();
    for (const day of plan.days) {
      map.set(day.date, day);
    }
    return map;
  }, [plan.days]);

  const plannedBreakDates = useMemo(() => {
    const set = new Set<IsoDate>();
    for (const block of plan.plannedBreaks) {
      let cursor = block.startDate;
      while (cursor <= block.endDate) {
        set.add(cursor);
        cursor = addDays(cursor, 1);
      }
    }
    return set;
  }, [plan.plannedBreaks]);

  const activeAdvancedCount = useMemo(() => countActiveAdvancedSettings(profile), [profile]);

  const handleUpdateProfile = useCallback(
    (updater: (prev: PlannerProfile) => PlannerProfile): void => {
      setProfile((prev) => {
        const rawNext = updater(prev);
        const nextBudget = rawNext.legalDays + rawNext.adminDays;
        const next =
          rawNext.maxxingDays !== null && rawNext.maxxingDays >= nextBudget
            ? { ...rawNext, maxxingDays: null }
            : rawNext;
        const invalidatesWindowChoice =
          next.legalDays !== prev.legalDays ||
          next.adminDays !== prev.adminDays ||
          next.region !== prev.region ||
          next.includeBankHoliday !== prev.includeBankHoliday ||
          next.remotePack !== prev.remotePack ||
          next.remoteOverlayMode !== prev.remoteOverlayMode ||
          next.enforceArt70 !== prev.enforceArt70 ||
          next.optimizationMode !== prev.optimizationMode ||
          next.maxxingDays !== prev.maxxingDays ||
          next.maxxingAllowedMonths !== prev.maxxingAllowedMonths ||
          next.schedule !== prev.schedule ||
          next.visperas !== prev.visperas ||
          next.blackoutMonths !== prev.blackoutMonths ||
          next.lockedDates !== prev.lockedDates;

        if (invalidatesWindowChoice && next.maxxingWindowStart === prev.maxxingWindowStart) {
          return { ...next, maxxingWindowStart: null };
        }
        return next;
      });
    },
    [],
  );

  const handleModeChange = useCallback(
    (mode: OptimizationMode): void => {
      setProfile((prev) => ({
        ...prev,
        optimizationMode: mode,
        maxxingWindowStart: null,
      }));
      trackEvent('plan_mode_changed', { year, mode });
    },
    [year],
  );

  const handleToggleTheme = useCallback((): void => {
    setTheme((prev) => {
      const next: ThemeMode = prev === 'dark' ? 'light' : 'dark';
      applyDocumentTheme(next);
      writeStoredTheme(next);
      return next;
    });
  }, []);

  const handleToggleSandwich = useCallback(
    (opportunity: SandwichOpportunity, action: 'apply' | 'remove'): void => {
      const nextState = action === 'apply' ? 'on' : 'off';
      setProfile((prev) => {
        const nextOverrides: Record<IsoDate, 'on' | 'off'> = { ...prev.manualOverrides };
        for (const date of opportunity.ptoDates) {
          nextOverrides[date] = nextState;
        }
        return {
          ...prev,
          manualOverrides: nextOverrides,
        };
      });

      trackEvent('sandwich_applied', {
        year,
        action,
        sandwich_id: opportunity.id,
        pto_cost: opportunity.ptoCost,
        total_days_off: opportunity.totalDaysOff,
      });

      pushToast(
        action === 'apply'
          ? profile.optimizationMode === 'vacaciones-maxxing'
            ? `Sánguche fijado manualmente (${opportunity.title}). Se descontará de tu racha de Vacaciones maxxing.`
            : `Sánguche aplicado: ${opportunity.title}.`
          : `Sánguche quitado: ${opportunity.title}.`,
        'positive',
      );
    },
    [year, profile.optimizationMode, pushToast],
  );

  const handleToggleDay = useCallback(
    (day: ResolvedDay): void => {
      const nextState = day.isPto ? 'off' : 'on';
      setProfile((prev) => ({
        ...prev,
        manualOverrides: {
          ...prev.manualOverrides,
          [day.date]: nextState,
        },
      }));
      trackEvent('day_toggled', {
        year,
        date: day.date,
        next_state: nextState,
      });
    },
    [year],
  );

  const handleJumpToMonth = useCallback(
    (month: number): void => {
      setHighlightedMonth(month);
      if (highlightTimerRef.current !== null) {
        clearTimeout(highlightTimerRef.current);
      }
      highlightTimerRef.current = setTimeout(() => {
        setHighlightedMonth(null);
      }, 2200);

      const scrollToMonth = (): void => {
        scrollRafRef.current = null;
        if (typeof document !== 'undefined') {
          const target = document.getElementById(`calendar-month-${month}`);
          if (typeof target?.scrollIntoView === 'function') {
            target.scrollIntoView({
              behavior: 'smooth',
              block: 'center',
            });
          }
        }
      };

      if (scrollRafRef.current !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(scrollRafRef.current);
        scrollRafRef.current = null;
      }

      if (calendarFilter !== 'all') {
        setCalendarFilter('all');
        if (typeof requestAnimationFrame === 'function') {
          scrollRafRef.current = requestAnimationFrame(scrollToMonth);
        } else {
          scrollToMonth();
        }
      } else {
        scrollToMonth();
      }
    },
    [calendarFilter],
  );

  const handleShare = useCallback((): void => {
    try {
      const hash = encodePlanToHash(profile);
      if (typeof window !== 'undefined') {
        window.history.replaceState(null, '', hash);
        const shareUrl = `${window.location.origin}${window.location.pathname}${hash}`;
        void copyTextToClipboard(shareUrl).then((copied) => {
          pushToast(
            copied
              ? 'Enlace del plan copiado al portapapeles.'
              : 'Enlace actualizado en la barra de direcciones.',
            'positive',
          );
        });
      }
      trackEvent('plan_shared', { year, pto_used: plan.kpis.ptoUsedTotal });
    } catch (error) {
      captureError(error, { action: 'share_plan', year });
      pushToast('No se pudo generar el enlace compartido.', 'warning');
    }
  }, [profile, year, plan.kpis.ptoUsedTotal, pushToast]);

  const handleDownloadIcs = useCallback((): void => {
    try {
      if (plan.plannedBreaks.length === 0) {
        pushToast(
          'Tu plan no tiene descansos con días pedidos: el .ics se descargaría vacío. Marca un sánguche o un día en el calendario primero.',
          'warning',
        );
        return;
      }
      const icsContent = generateIcs(plan);
      const blob = new Blob([icsContent], { type: 'text/calendar;charset=utf-8' });
      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = objectUrl;
      anchor.download = `sanguche-${year}.ics`;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      URL.revokeObjectURL(objectUrl);

      trackEvent('ics_downloaded', { year, breaks_count: plan.plannedBreaks.length });
      pushToast(`Calendario sanguche-${year}.ics descargado.`, 'positive');
    } catch (error) {
      captureError(error, { action: 'download_ics', year });
      pushToast('No se pudo descargar el archivo .ics.', 'warning');
    }
  }, [plan, year, pushToast]);

  const handleCopyRequest = useCallback((): void => {
    const requestText = generatePtoRequestText(plan);
    void copyTextToClipboard(requestText).then((copied) => {
      trackEvent('pto_request_copied', { year, pto_used: plan.kpis.ptoUsedTotal });
      pushToast(
        copied
          ? 'Solicitud copiada para enviar por Slack o correo.'
          : 'No pudimos acceder al portapapeles en este navegador.',
        copied ? 'positive' : 'warning',
      );
    });
  }, [plan, year, pushToast]);

  const handleReset = useCallback((): void => {
    const previousProfile = profile;
    const previousHash =
      typeof window !== 'undefined' && window.location.hash.startsWith('#plan=')
        ? window.location.hash
        : '';
    skipNextPersistRef.current = true;
    clearStoredProfile(year);
    if (typeof window !== 'undefined' && window.location.hash) {
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
    }
    setProfile(DEFAULT_PLANNER_PROFILE(year));
    trackEvent('plan_reset', { year });
    pushToast(`Plan ${year} restablecido a los valores por defecto.`, 'default', {
      label: 'Deshacer',
      onClick: () => {
        if (previousHash && typeof window !== 'undefined') {
          window.history.replaceState(null, '', previousHash);
        }
        setProfile(previousProfile);
        pushToast('Cambios recuperados.', 'positive');
      },
    });
    if (previousHash) {
      pushToast('El enlace compartido también se quitó de la barra de direcciones.', 'default');
    }
  }, [profile, year, pushToast]);

  const handleYearLinkClick = useCallback(
    (targetYear: SupportedYear): void => {
      trackEvent('year_changed', { from_year: year, to_year: targetYear });
    },
    [year],
  );

  return (
    <div className="flex flex-col gap-6">
      <SiteTopBar
        year={year}
        kpis={plan.kpis}
        theme={theme}
        showMultiplier={profile.showMultiplier}
        onYearLinkClick={handleYearLinkClick}
        onToggleTheme={handleToggleTheme}
      />

      <HeroKpiBar
        year={year}
        profile={profile}
        activeAdvancedCount={activeAdvancedCount}
        kpis={plan.kpis}
        maxxingSelectedWindow={plan.vacacionesMaxxing.selectedWindow}
        onUpdateProfile={handleUpdateProfile}
        onModeChange={handleModeChange}
        onOpenAdvanced={() => setDrawerOpen(true)}
        onShare={handleShare}
        onDownloadIcs={handleDownloadIcs}
      />

      <div className="ch-container flex flex-col gap-8 px-4 sm:px-6">
        <PlanNotices warnings={plan.warnings} />

        <CustomizationPanel
          profile={profile}
          drawerOpen={drawerOpen}
          daysByDate={daysByDate}
          onDrawerOpenChange={setDrawerOpen}
          onUpdateProfile={handleUpdateProfile}
          onModeChange={handleModeChange}
        />

        {profile.optimizationMode === 'vacaciones-maxxing' ? (
          <VacacionesMaxxingPanel
            year={year}
            profile={profile}
            summary={plan.vacacionesMaxxing}
            daysByDate={daysByDate}
            onUpdateProfile={handleUpdateProfile}
            onJumpToMonth={handleJumpToMonth}
          />
        ) : null}

        <TopSandwiches
          year={year}
          opportunities={plan.topSandwiches}
          daysByDate={daysByDate}
          isMaxxingMode={profile.optimizationMode === 'vacaciones-maxxing'}
          showMultiplier={profile.showMultiplier}
          onToggleSandwich={handleToggleSandwich}
          onJumpToMonth={handleJumpToMonth}
        />

        {plan.plannedBreaks.length > 0 ? (
          <section aria-labelledby="planned-breaks-heading" className="flex flex-col gap-3">
            <h2 id="planned-breaks-heading" className="text-xl font-bold sm:text-2xl">
              Descansos planificados ({plan.plannedBreaks.length})
            </h2>
            <div className="ch-panel p-4 sm:p-5">
              <ChTimeline>
                {plan.plannedBreaks.map((block) => (
                  <li key={block.id} className="pb-1 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <time
                        dateTime={block.startDate}
                        className="font-bold"
                        style={{ color: 'var(--text)' }}
                      >
                        {formatDateEsCL(block.startDate, { shortMonth: true })} –{' '}
                        {formatDateEsCL(block.endDate, { shortMonth: true })}
                      </time>
                      <ChBadge
                        variant={
                          profile.showMultiplier && block.multiplier >= 3 ? 'positive' : 'default'
                        }
                      >
                        {profile.showMultiplier
                          ? `${block.totalDays} días libres · ${formatMultiplierEs(block.multiplier, 1)}`
                          : `${block.totalDays} días libres`}
                      </ChBadge>
                    </div>
                    <p className="mt-1 text-xs sm:text-sm" style={{ color: 'var(--accent)' }}>
                      Pides {formatDaysShort(block.ptoCost)}
                      {block.adminPtoCost > 0
                        ? ` (${formatNumberEs(block.legalPtoCost)} legales + ${formatNumberEs(block.adminPtoCost)} adm.)`
                        : ''}
                    </p>
                    <p className="mt-0.5 text-xs" style={{ color: 'var(--text-muted)' }}>
                      Retorno:{' '}
                      {block.returnToWorkDate
                        ? formatDateEsCL(block.returnToWorkDate, {
                            includeWeekday: true,
                            includeYear: true,
                          })
                        : `primer día hábil de ${year + 1}`}
                    </p>
                  </li>
                ))}
              </ChTimeline>
            </div>
          </section>
        ) : null}

        <YearCalendar
          year={year}
          days={plan.days}
          blackoutMonths={profile.blackoutMonths}
          showRemoteLegend={profile.remotePack !== 'none'}
          plannedBreakDates={plannedBreakDates}
          highlightedMonth={highlightedMonth}
          filter={calendarFilter}
          onFilterChange={setCalendarFilter}
          onToggleDay={handleToggleDay}
        />

        <ExportBar
          year={year}
          hasPlannedBreaks={plan.plannedBreaks.length > 0}
          onShare={handleShare}
          onDownloadIcs={handleDownloadIcs}
          onCopyRequest={handleCopyRequest}
          onReset={handleReset}
        />
      </div>

      <ChToastRegion
        ref={toastRegionRef}
        label="Notificaciones"
        position="bottom-right"
        data-testid="toast-region"
      />
    </div>
  );
}
