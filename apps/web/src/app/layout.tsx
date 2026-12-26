import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import '@/styles/globals.css';
import { AppShell } from '@/components/layout/AppShell';
import { THEME_SCRIPT } from '@/features/settings/theme/themeScript';
import { Providers } from './providers';

/** Served from this site, so it works offline and no font service sees the visitor. */
const hankenGrotesk = localFont({
  src: '../fonts/hanken-grotesk-latin-wght-normal.woff2',
  weight: '100 900',
  variable: '--font-sans',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'StudyQuest',
  description: 'Local-first study tracking and productivity app.',
  applicationName: 'StudyQuest',
  manifest: '/manifest.json',
  icons: {
    icon: [
      { url: '/icons/icon.svg', type: 'image/svg+xml' },
      { url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
    ],
    apple: { url: '/icons/apple-touch-icon.png', sizes: '180x180' },
  },
  appleWebApp: { capable: true, title: 'StudyQuest', statusBarStyle: 'default' },
  formatDetection: { telephone: false, date: false },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  // No themeColor: the theme script owns that tag, because the user's choice can
  // differ from the system setting.
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    // The theme script changes <html> before React hydrates it.
    <html lang="en" className={hankenGrotesk.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>
        <Providers>
          <AppShell>{children}</AppShell>
        </Providers>
      </body>
    </html>
  );
}
