'use client';

import { MotionConfig } from 'framer-motion';
import type { ReactNode } from 'react';
import { SessionProvider } from '@/lib/session';
import { SocketProvider } from '@/lib/socket';
import { UiProvider } from '@/lib/ui';

export function Providers({ children }: { children: ReactNode }) {
  return (
    <MotionConfig reducedMotion="user">
      <SessionProvider>
        <SocketProvider>
          <UiProvider>{children}</UiProvider>
        </SocketProvider>
      </SessionProvider>
    </MotionConfig>
  );
}
