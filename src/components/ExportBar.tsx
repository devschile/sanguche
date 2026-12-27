'use client';

import type { ReactNode } from 'react';
import { ChButton, ChCard } from '@devschile/chucao/react';

export interface ExportBarProps {
  year: number;
  hasPlannedBreaks: boolean;
  onShare: () => void;
  onDownloadIcs: () => void;
  onCopyRequest: () => void;
  onReset: () => void;
}

export function ExportBar({
  year,
  hasPlannedBreaks,
  onShare,
  onDownloadIcs,
  onCopyRequest,
  onReset,
}: ExportBarProps): ReactNode {
  return (
    <ChCard>
      <div
        className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
        data-testid="export-bar"
      >
        <div>
          <h2 className="text-base font-bold" style={{ color: 'var(--text)' }}>
            Exportar y compartir plan {year}
          </h2>
          <p className="text-xs sm:text-sm" style={{ color: 'var(--text-muted)' }}>
            Tu plan se guarda automáticamente en este navegador. Compártelo por enlace o llévalo a
            tu calendario.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ChButton variant="primary" size="sm" onChClick={onShare}>
            Compartir enlace
          </ChButton>
          <ChButton variant="secondary" size="sm" onChClick={onDownloadIcs}>
            Descargar .ics
          </ChButton>
          <ChButton
            variant="secondary"
            size="sm"
            disabled={!hasPlannedBreaks}
            onChClick={onCopyRequest}
          >
            Copiar solicitud (Slack / Correo)
          </ChButton>
          <ChButton variant="ghost" size="sm" onChClick={onReset}>
            Restablecer
          </ChButton>
        </div>
      </div>
    </ChCard>
  );
}
