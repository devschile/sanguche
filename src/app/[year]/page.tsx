import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { Footer } from '@/components/Footer';
import { PlannerApp } from '@/components/PlannerApp';
import { SUPPORTED_YEARS, type SupportedYear } from '@/types';

export const dynamicParams = false;

export function generateStaticParams(): Array<{ year: string }> {
  return SUPPORTED_YEARS.map((year) => ({ year: String(year) }));
}

function parseSupportedYear(raw: string): SupportedYear | null {
  const num = Number(raw);
  if (num === 2027 || num === 2028) {
    return num;
  }
  return null;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ year: string }>;
}): Promise<Metadata> {
  const { year: rawYear } = await params;
  const year = parseSupportedYear(rawYear);
  if (!year) {
    return {
      title: 'Año no disponible',
    };
  }

  return {
    title: `Sánguche ${year} — Feriados y Vacaciones en Chile`,
    description: `Planifica tus vacaciones y feriados de Chile en ${year}. Descubre los mejores sánguches según tu jornada laboral, turnos, región y bolsa de días.`,
    alternates: {
      canonical: `/${year}`,
    },
    openGraph: {
      title: `Sánguche ${year} — Planificador de Vacaciones y Feriados en Chile`,
      description: `Optimiza tus vacaciones y fines de semana largos en Chile durante ${year}. Gratis, sin login y abierto por devsChile.`,
      url: `https://sanguche.devschile.cl/${year}`,
      locale: 'es_CL',
      type: 'website',
    },
  };
}

export default async function YearPlannerPage({
  params,
}: {
  params: Promise<{ year: string }>;
}): Promise<ReactNode> {
  const { year: rawYear } = await params;
  const year = parseSupportedYear(rawYear);

  if (!year) {
    notFound();
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="ch-container px-4 pt-8 pb-4 sm:px-6">
        <p
          className="text-xs font-semibold uppercase tracking-widest"
          style={{ color: 'var(--accent)' }}
        >
          devsChile · Planificador abierto de feriados
        </p>
        <h1 className="mt-1 text-3xl font-bold tracking-tight sm:text-4xl">Sánguche {year}</h1>
        <p
          className="mt-2 max-w-2xl text-sm leading-relaxed sm:text-base"
          style={{ color: 'var(--text-muted)' }}
        >
          Exprime tus días hábiles de vacaciones y feriados en Chile para {year}. Personaliza tu
          jornada, turnos rotativos, región, feriado bancario o calendario remoto y exporta tu plan
          en un clic.
        </p>
      </header>

      <main className="flex-1">
        <PlannerApp key={year} year={year} />
      </main>

      <Footer />
    </div>
  );
}
