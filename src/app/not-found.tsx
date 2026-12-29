import Link from 'next/link';
import type { ReactNode } from 'react';
import { Footer } from '@/components/Footer';
import { SUPPORTED_YEARS } from '@/types';

export const metadata = {
  title: 'Página no encontrada',
  description: 'La página que buscas no existe en Sánguche.',
};

export default function NotFound(): ReactNode {
  return (
    <div className="flex min-h-dvh flex-col">
      <header
        className="border-b backdrop-blur-md"
        style={{
          backgroundColor: 'color-mix(in srgb, var(--bg) 88%, transparent)',
          borderColor: 'var(--border)',
        }}
      >
        <div className="ch-container flex h-14 items-center justify-between gap-3 px-4 sm:px-6">
          <Link
            href="/"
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
        </div>
      </header>
      <main className="flex flex-1 items-center justify-center px-4 py-16 sm:px-6">
        <div className="ch-panel flex max-w-md flex-col items-center gap-4 p-8 text-center">
          <p
            className="font-mono text-sm font-semibold tracking-wide uppercase"
            style={{ color: 'var(--text-muted)' }}
          >
            Error 404
          </p>
          <h1 className="text-2xl font-bold sm:text-3xl">Esta página no existe en Sánguche</h1>
          <p className="text-sm leading-relaxed" style={{ color: 'var(--text-muted)' }}>
            Solo planificamos vacaciones para los años disponibles. Elige uno de estos:
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            {SUPPORTED_YEARS.map((year) => (
              <Link
                key={year}
                href={`/${year}`}
                className="rounded-md border px-4 py-2 text-sm font-semibold transition-colors"
                style={{
                  borderColor: 'var(--border)',
                  backgroundColor: 'var(--surface)',
                  color: 'var(--text)',
                }}
              >
                Planificar {year}
              </Link>
            ))}
          </div>
          <Link
            href="/"
            className="text-sm underline underline-offset-4"
            style={{ color: 'var(--accent)' }}
          >
            Volver al inicio
          </Link>
        </div>
      </main>
      <Footer />
    </div>
  );
}
