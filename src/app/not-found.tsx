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
