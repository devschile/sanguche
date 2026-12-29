'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { formatMultiplierEs, formatNumberEs } from '@/engine';
import { SUPPORTED_YEARS, type PlanKpis, type SupportedYear } from '@/types';

export interface SiteTopBarProps {
  year: SupportedYear;
  kpis: PlanKpis;
  showMultiplier?: boolean;
  theme: 'dark' | 'light';
  onYearLinkClick: (targetYear: SupportedYear) => void;
  onToggleTheme: () => void;
}

function formatCompactDays(value: number): string {
  return formatNumberEs(value);
}

export function SiteTopBar({
  year,
  kpis,
  showMultiplier = false,
  theme,
  onYearLinkClick,
  onToggleTheme,
}: SiteTopBarProps): ReactNode {
  const multiplierLabel = kpis.multiplier > 0 ? formatMultiplierEs(kpis.multiplier, 1) : '0,0×';

  return (
    <header
      className="sticky top-0 z-30 border-b backdrop-blur-md"
      style={{
        backgroundColor: 'color-mix(in srgb, var(--bg) 88%, transparent)',
        borderColor: 'var(--border)',
      }}
    >
      <div className="ch-container flex h-14 items-center justify-between gap-3 px-4 sm:px-6">
        <Link
          href={`/${year}`}
          className="inline-flex min-w-0 items-center gap-2.5 focus-visible:outline-2 focus-visible:outline-offset-2"
          style={{ outlineColor: 'var(--accent)' }}
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 32 32"
            width="28"
            height="28"
            className="shrink-0"
            fill="none"
          >
            <rect width="32" height="32" rx="7" fill="var(--color-brand-huemul-light)" />
            <rect x="6" y="8" width="20" height="4.5" rx="2.25" fill="#f6f3fa" />
            <rect x="7.5" y="13.75" width="17" height="4.5" rx="2.25" fill="#2dd4bf" />
            <rect x="6" y="19.5" width="20" height="4.5" rx="2.25" fill="#f6f3fa" />
          </svg>
          <span className="flex flex-wrap items-baseline gap-x-2">
            <span
              className="ch-heading text-base font-bold tracking-tight"
              style={{ color: 'var(--text)' }}
            >
              Sánguche
            </span>
            <span className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
              devsChile
            </span>
          </span>
        </Link>

        <div
          className="hidden items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold tabular-nums md:inline-flex"
          style={{
            backgroundColor: 'var(--surface)',
            borderColor: 'var(--border)',
            color: 'var(--text-muted)',
          }}
          aria-hidden="true"
        >
          <span>{formatCompactDays(kpis.ptoUsedTotal)}d pedidos</span>
          <span>→</span>
          <span style={{ color: 'var(--text)' }}>{kpis.totalFreeDaysAchieved}d libres</span>
          {showMultiplier ? (
            <>
              <span>·</span>
              <span className="font-mono" style={{ color: 'var(--accent)' }}>
                {multiplierLabel}
              </span>
            </>
          ) : null}
        </div>

        <div className="flex shrink-0 items-center gap-2 sm:gap-3">
          <nav
            aria-label="Selector de año"
            className="inline-flex items-center gap-0.5 rounded-md border p-0.5"
            style={{
              backgroundColor: 'var(--surface)',
              borderColor: 'var(--border)',
            }}
          >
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
                  className="rounded px-2.5 py-1 text-xs font-semibold tabular-nums transition-colors sm:text-sm"
                  style={
                    isActive
                      ? {
                          backgroundColor: 'var(--accent)',
                          color: 'var(--color-accent-text)',
                        }
                      : {
                          color: 'var(--text-muted)',
                        }
                  }
                >
                  {itemYear}
                </Link>
              );
            })}
          </nav>

          <a
            href="https://github.com/devschile/sanguche"
            target="_blank"
            rel="noopener noreferrer"
            className="hidden text-sm font-medium transition-opacity hover:opacity-80 sm:inline"
            style={{ color: 'var(--text)' }}
          >
            GitHub
          </a>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}
            className="inline-flex h-8 w-8 items-center justify-center rounded-md border transition-colors"
            style={{
              backgroundColor: 'var(--surface)',
              borderColor: 'var(--border)',
              color: 'var(--text)',
            }}
          >
            {theme === 'dark' ? (
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                width="16"
                height="16"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <circle cx="12" cy="12" r="4" />
                <path d="M12 2v2" />
                <path d="M12 20v2" />
                <path d="m4.93 4.93 1.41 1.41" />
                <path d="m17.66 17.66 1.41 1.41" />
                <path d="M2 12h2" />
                <path d="M20 12h2" />
                <path d="m6.34 17.66-1.41 1.41" />
                <path d="m19.07 4.93-1.41 1.41" />
              </svg>
            ) : (
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                width="16"
                height="16"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
              </svg>
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
