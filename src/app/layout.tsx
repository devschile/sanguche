import type { Metadata, Viewport } from 'next';
import { Fira_Sans, Inconsolata } from 'next/font/google';
import type { ReactNode } from 'react';
import './globals.css';

const firaSans = Fira_Sans({
  subsets: ['latin'],
  weight: ['400', '600', '700'],
  variable: '--font-fira-sans',
  display: 'swap',
});

const inconsolata = Inconsolata({
  subsets: ['latin'],
  weight: ['400', '600', '700'],
  variable: '--font-inconsolata',
  display: 'swap',
});

export const metadata: Metadata = {
  metadataBase: new URL('https://sanguche.devschile.cl'),
  title: {
    default: 'Sánguche — Planificador de Vacaciones y Feriados en Chile',
    template: '%s | Sánguche — devsChile',
  },
  description:
    'Optimiza tus vacaciones y feriados en Chile. Encuentra los mejores sánguches y fines de semana largos según tu jornada, turnos, región y días disponibles.',
  applicationName: 'Sánguche',
  authors: [{ name: 'devsChile', url: 'https://devschile.cl' }],
  keywords: [
    'feriados chile',
    'vacaciones chile',
    'sánguche',
    'días hábiles',
    'feriados 2027',
    'feriados 2028',
    'devschile',
  ],
  icons: {
    icon: '/favicon.svg',
  },
  openGraph: {
    type: 'website',
    locale: 'es_CL',
    url: 'https://sanguche.devschile.cl',
    siteName: 'Sánguche — devsChile',
    title: 'Sánguche — Planificador de Vacaciones y Feriados en Chile',
    description:
      'Optimiza tus días de vacaciones y feriados en Chile con un planificador abierto, rápido y sin login.',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Sánguche — Planificador de Vacaciones y Feriados en Chile',
    description:
      'Encuentra los mejores sánguches y fines de semana largos en Chile según tu jornada real.',
  },
};

export const viewport: Viewport = {
  themeColor: '#f6f3fa',
};

const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem('sanguche:theme');if(t==='dark'){document.documentElement.removeAttribute('data-theme');}else{document.documentElement.setAttribute('data-theme','light');}}catch(e){}})();`;

export default function RootLayout({ children }: { children: ReactNode }): ReactNode {
  return (
    <html
      lang="es-CL"
      data-theme="light"
      suppressHydrationWarning
      className={`${firaSans.variable} ${inconsolata.variable}`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
