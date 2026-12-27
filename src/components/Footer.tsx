import type { ReactNode } from 'react';

export function Footer(): ReactNode {
  return (
    <footer
      className="mt-12 border-t py-8 text-sm"
      style={{
        borderColor: 'var(--border)',
        color: 'var(--text-muted)',
      }}
    >
      <div className="ch-container flex flex-col gap-4 px-4 sm:px-6">
        <p className="leading-relaxed" style={{ color: 'var(--text)' }}>
          Basado en la legislación chilena vigente. El Congreso puede aprobar feriados puente
          adicionales.
        </p>
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm">
          <p>
            Proyecto abierto y sin fines de lucro de la comunidad{' '}
            <strong style={{ color: 'var(--text)' }}>devsChile SpA</strong> · Licencia MIT · Sin
            cookies ni login.
          </p>
          <nav aria-label="Enlaces de la comunidad" className="flex flex-wrap items-center gap-4">
            <a
              href="https://github.com/devschile/sanguche"
              target="_blank"
              rel="noopener noreferrer"
              className="underline decoration-dotted underline-offset-4 transition-colors hover:opacity-100"
              style={{ color: 'var(--accent)' }}
            >
              Código fuente (GitHub)
            </a>
            <a
              href="https://feriados.devschile.cl"
              target="_blank"
              rel="noopener noreferrer"
              className="underline decoration-dotted underline-offset-4 transition-colors hover:opacity-100"
              style={{ color: 'var(--accent)' }}
            >
              Referencia feriados.devschile.cl
            </a>
          </nav>
        </div>
      </div>
    </footer>
  );
}
