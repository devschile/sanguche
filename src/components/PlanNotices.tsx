'use client';

import { useId, useState, type ReactNode } from 'react';

export interface PlanNoticesProps {
  warnings: readonly string[];
}

export function PlanNotices({ warnings }: PlanNoticesProps): ReactNode {
  // Collapsed by default: the notice bar stays visible above the fold, and the
  // warnings only expand when the user asks for them.
  const [collapsed, setCollapsed] = useState(true);
  const listId = useId();

  if (warnings.length === 0) {
    return null;
  }

  const headingText =
    warnings.length === 1 ? 'Nota sobre tu plan' : `Notas sobre tu plan (${warnings.length})`;

  return (
    <section
      aria-label="Notas sobre tu plan"
      data-testid="plan-warnings"
      className="ch-panel overflow-hidden"
      style={{ borderLeft: '3px solid var(--accent)' }}
    >
      <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            width="16"
            height="16"
            className="shrink-0"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            style={{ color: 'var(--accent)' }}
          >
            <circle cx="12" cy="12" r="10" />
            <path d="M12 16v-4" />
            <path d="M12 8h.01" />
          </svg>
          <span className="text-xs font-semibold sm:text-sm" style={{ color: 'var(--text)' }}>
            {headingText}
          </span>
        </div>

        <button
          type="button"
          data-testid="plan-warnings-toggle"
          aria-expanded={!collapsed}
          aria-controls={listId}
          onClick={() => setCollapsed((prev) => !prev)}
          className="inline-flex shrink-0 items-center gap-1 rounded px-2 py-1 text-xs font-semibold transition-colors hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-2"
          style={{
            color: 'var(--accent)',
            outlineColor: 'var(--accent)',
          }}
        >
          <span>{collapsed ? 'Ver detalle' : 'Ocultar'}</span>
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
              transform: collapsed ? 'rotate(-90deg)' : 'rotate(0deg)',
              transition: 'transform var(--duration-fast) var(--easing-default)',
            }}
          >
            <path d="m6 9 6 6 6-6" />
          </svg>
        </button>
      </div>

      {!collapsed ? (
        <ul
          id={listId}
          className={`flex flex-col gap-1.5 border-t px-3.5 py-2.5 text-xs leading-relaxed sm:text-sm ${warnings.length > 1 ? 'list-disc pl-8' : ''}`}
          style={{
            borderColor: 'var(--border)',
            color: 'var(--text-muted)',
          }}
        >
          {warnings.map((warning, index) => (
            <li key={`notice-${index}`}>{warning}</li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
