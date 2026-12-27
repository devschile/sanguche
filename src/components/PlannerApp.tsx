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
import { ChAlert, ChBadge, ChCard, ChToastRegion } from '@devschile/chucao/react';
import { getHolidayDataset, getRemoteOverlayDataset } from '@/data/holidays';
import {
  clearStoredProfile,
  decodePlanFromHash,
  encodePlanToHash,
  formatDateEsCL,
  generateIcs,
  generatePtoRequestText,
  loadStoredProfile,
  optimizePlan,
  saveStoredProfile,
} from '@/engine';
import { initAnalytics, trackEvent } from '@/lib/analytics';
import { captureError, initMonitoring } from '@/lib/monitoring';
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
import { TopSandwiches } from './TopSandwiches';
import { YearCalendar } from './YearCalendar';

export interface PlannerAppProps {
  year: SupportedYear;
}

type ToastVariant = 'default' | 'positive' | 'warning';

interface ChToastElementLike extends HTMLElement {
  variant: ToastVariant;
  dismissLabel: string;
}

const MAX_ACTIVE_TOASTS = 3;

function formatDaysShort(value: number): string {
  const num = Number.isInteger(value) ? String(value) : String(value).replace('.', ',');
  return `${num} ${value === 1 ? 'día hábil' : 'días hábiles'}`;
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
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [syncVersion, setSyncVersion] = useState(0);
  const hasHydratedRef = useRef(false);
  const skipNextPersistRef = useRef(false);
  const toastRegionRef = useRef<ComponentRef<typeof ChToastRegion>>(null);

  const pushToast = useCallback((message: string, variant: ToastVariant = 'positive'): void => {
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
    region.appendChild(toast);
  }, []);

  useEffect(() => {
    defineChToast();
    initMonitoring();
    initAnalytics();

    if (typeof window === 'undefined') {
      return;
    }

    let cancelled = false;
    const hash = window.location.hash;

    queueMicrotask(() => {
      if (cancelled) {
        return;
      }

      if (hash.startsWith('#plan=')) {
        const decoded = decodePlanFromHash(hash, year);
        if (decoded.ok) {
          setProfile(decoded.profile);
          setSyncVersion((v) => v + 1);
          pushToast('Plan cargado desde el enlace compartido.', 'default');
        } else {
          const stored = loadStoredProfile(year);
          setProfile(stored ?? DEFAULT_PLANNER_PROFILE(year));
          setSyncVersion((v) => v + 1);
          if (decoded.error === 'year_mismatch' && decoded.decodedYear) {
            pushToast(
              `El enlace corresponde a ${decoded.decodedYear}; mostramos tu plan de ${year}.`,
              'warning',
            );
          } else {
            pushToast('El enlace compartido no es válido; cargamos tu plan local.', 'warning');
          }
        }
      } else {
        const stored = loadStoredProfile(year);
        setProfile(stored ?? DEFAULT_PLANNER_PROFILE(year));
        if (stored) {
          setSyncVersion((v) => v + 1);
        }
      }

      hasHydratedRef.current = true;
    });

    return () => {
      cancelled = true;
    };
  }, [year, pushToast]);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }
    const handleHashChange = (): void => {
      const hash = window.location.hash;
      if (!hash.startsWith('#plan=')) {
        return;
      }
      const decoded = decodePlanFromHash(hash, year);
      if (decoded.ok) {
        setProfile(decoded.profile);
        setSyncVersion((v) => v + 1);
        pushToast('Plan actualizado desde el enlace.', 'default');
      }
    };
    window.addEventListener('hashchange', handleHashChange);
    return () => {
      window.removeEventListener('hashchange', handleHashChange);
    };
  }, [year, pushToast]);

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

  const handleUpdateProfile = useCallback(
    (updater: (prev: PlannerProfile) => PlannerProfile): void => {
      setProfile((prev) => updater(prev));
    },
    [],
  );

  const handleModeChange = useCallback(
    (mode: OptimizationMode): void => {
      setProfile((prev) => ({ ...prev, optimizationMode: mode }));
      trackEvent('plan_mode_changed', { year, mode });
    },
    [year],
  );

  const handleToggleTheme = useCallback((): void => {
    setTheme((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark';
      if (typeof document !== 'undefined') {
        if (next === 'light') {
          document.documentElement.setAttribute('data-theme', 'light');
        } else {
          document.documentElement.removeAttribute('data-theme');
        }
      }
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
          ? `Sánguche aplicado: ${opportunity.title}.`
          : `Sánguche quitado: ${opportunity.title}.`,
        'positive',
      );
    },
    [year, pushToast],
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
    skipNextPersistRef.current = true;
    clearStoredProfile(year);
    if (typeof window !== 'undefined' && window.location.hash) {
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
    }
    setProfile(DEFAULT_PLANNER_PROFILE(year));
    setSyncVersion((v) => v + 1);
    trackEvent('plan_reset', { year });
    pushToast(`Plan ${year} restablecido a los valores por defecto.`, 'default');
  }, [year, pushToast]);

  const handleYearLinkClick = useCallback(
    (targetYear: SupportedYear): void => {
      trackEvent('year_changed', { from_year: year, to_year: targetYear });
    },
    [year],
  );

  return (
    <div className="flex flex-col gap-6">
      <HeroKpiBar
        year={year}
        optimizationMode={profile.optimizationMode}
        enforceArt70={profile.enforceArt70}
        kpis={plan.kpis}
        theme={theme}
        onModeChange={handleModeChange}
        onYearLinkClick={handleYearLinkClick}
        onToggleTheme={handleToggleTheme}
      />

      <div className="ch-container flex flex-col gap-8 px-4 sm:px-6">
        {plan.warnings.length > 0 ? (
          <div className="flex flex-col gap-2" data-testid="plan-warnings">
            {plan.warnings.map((warning, index) => (
              <ChAlert key={`warning-${index}`} variant="warning">
                {warning}
              </ChAlert>
            ))}
          </div>
        ) : null}

        <ExportBar
          year={year}
          hasPlannedBreaks={plan.plannedBreaks.length > 0}
          onShare={handleShare}
          onDownloadIcs={handleDownloadIcs}
          onCopyRequest={handleCopyRequest}
          onReset={handleReset}
        />

        <CustomizationPanel
          profile={profile}
          syncVersion={syncVersion}
          onUpdateProfile={handleUpdateProfile}
          onModeChange={handleModeChange}
        />

        <TopSandwiches
          year={year}
          opportunities={plan.topSandwiches}
          onToggleSandwich={handleToggleSandwich}
        />

        {plan.plannedBreaks.length > 0 ? (
          <section aria-labelledby="planned-breaks-heading" className="flex flex-col gap-3">
            <h2 id="planned-breaks-heading" className="text-xl font-bold sm:text-2xl">
              Descansos planificados ({plan.plannedBreaks.length})
            </h2>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {plan.plannedBreaks.map((block) => (
                <ChCard key={block.id}>
                  <div className="flex flex-col gap-1.5 p-4 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold" style={{ color: 'var(--text)' }}>
                        {formatDateEsCL(block.startDate, { shortMonth: true })} –{' '}
                        {formatDateEsCL(block.endDate, { shortMonth: true })}
                      </span>
                      <ChBadge variant={block.multiplier >= 3 ? 'positive' : 'default'}>
                        {block.totalDays} días libres · {block.multiplier.toFixed(1)}×
                      </ChBadge>
                    </div>
                    <p className="text-xs sm:text-sm" style={{ color: 'var(--accent)' }}>
                      Pides {formatDaysShort(block.ptoCost)}
                      {block.adminPtoCost > 0
                        ? ` (${block.legalPtoCost} legales + ${block.adminPtoCost} adm.)`
                        : ''}
                    </p>
                    <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                      Retorno:{' '}
                      {block.returnToWorkDate
                        ? formatDateEsCL(block.returnToWorkDate, {
                            includeWeekday: true,
                            includeYear: true,
                          })
                        : `primer día hábil de ${year + 1}`}
                    </p>
                  </div>
                </ChCard>
              ))}
            </div>
          </section>
        ) : null}

        <YearCalendar
          year={year}
          days={plan.days}
          blackoutMonths={profile.blackoutMonths}
          showRemoteLegend={profile.remotePack !== 'none'}
          onToggleDay={handleToggleDay}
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
