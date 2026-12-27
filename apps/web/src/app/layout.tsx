import '@fontsource-variable/bricolage-grotesque/standard.css';
import '@fontsource-variable/martian-mono/standard.css';
import './globals.css';

import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { Chrome } from '@/components/Chrome';
import { Providers } from './providers';

export const metadata: Metadata = {
  title: { default: 'Longtail — name what nobody else will', template: '%s · Longtail' },
  description:
    'A multiplayer trivia game where every correct answer counts and the rarest one wins. Daily challenge, private rooms, public games and practice.',
};

export const viewport: Viewport = { themeColor: '#0e0e10', width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Providers>
          <Chrome />
          {children}
        </Providers>
      </body>
    </html>
  );
}
