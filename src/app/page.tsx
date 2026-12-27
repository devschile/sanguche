import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Footer } from '@/components/Footer';
import { PlannerApp } from '@/components/PlannerApp';
import type { SupportedYear } from '@/types';

const DEFAULT_YEAR: SupportedYear = 2027;

export const metadata: Metadata = {
  title: 'Sánguche 2027 — Planificador de Vacaciones y Feriados en Chile',
  description:
    'Optimiza tus vacaciones y feriados 2027 en Chile. Encuentra los mejores sánguches según tu jornada, turnos, región, días administrativos y feriados remotos.',
  alternates: {
    canonical: '/',
  },
  openGraph: {
    title: 'Sánguche 2027 — Planificador de Vacaciones y Feriados en Chile',
    description:
      'Calcula los mejores sánguches y fines de semana largos de Chile en 2027 con tu jornada real, gratis y sin login.',
    url: 'https://sanguche.devschile.cl/',
    locale: 'es_CL',
    type: 'website',
  },
};

export default function HomePage(): ReactNode {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="ch-container px-4 pt-8 pb-4 sm:px-6">
        <p
          className="text-xs font-semibold uppercase tracking-widest"
          style={{ color: 'var(--accent)' }}
        >
          devsChile · Planificador abierto de feriados
        </p>
        <h1 className="mt-1 text-3xl font-bold tracking-tight sm:text-4xl">
          Sánguche {DEFAULT_YEAR}
        </h1>
        <p
          className="mt-2 max-w-2xl text-sm leading-relaxed sm:text-base"
          style={{ color: 'var(--text-muted)' }}
        >
          Exprime tus días hábiles de vacaciones y feriados en Chile. Personaliza tu jornada, turnos
          rotativos, región, feriado bancario o calendario remoto y exporta tu plan en un clic.
        </p>
      </header>

      <main className="flex-1">
        <PlannerApp key={DEFAULT_YEAR} year={DEFAULT_YEAR} />
      </main>

      <Footer />
    </div>
  );
}
