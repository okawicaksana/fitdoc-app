import type { Metadata, Viewport } from 'next';
import { Inter, Plus_Jakarta_Sans, IBM_Plex_Mono } from 'next/font/google';
import './globals.css';

// next/font self-hosts these at build time (no runtime call to Google Fonts,
// no layout shift) and exposes them as CSS variables consumed by
// tailwind.config.ts (`fontFamily.body/display/data`).
const inter = Inter({
  subsets: ['latin'],
  variable: '--font-body',
});

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ['latin'],
  variable: '--font-display',
});

const ibmPlexMono = IBM_Plex_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-data',
});

export const metadata: Metadata = {
  title: 'FitDoc — Adaptive Gym Tracker & Planner',
  description:
    'Pelacak & perencana latihan gym yang adaptif terhadap jadwal praktek dan tingkat kelelahan dokter.',
};

export const viewport: Viewport = {
  themeColor: '#0A0D10',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="id"
      className={`dark ${inter.variable} ${plusJakartaSans.variable} ${ibmPlexMono.variable}`}
    >
      <body className="min-h-screen bg-base-950 font-body text-white antialiased">
        {children}
      </body>
    </html>
  );
}
