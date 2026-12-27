import type { ReactNode } from 'react';
import { Button } from './Button';

/** A marker running along a little curve. */
export function Loading({ label = 'Loading' }: { label?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-4 py-16" role="status">
      <svg width="120" height="40" viewBox="0 0 120 40" aria-hidden>
        <path id="loading-curve" d="M4 4 C20 30 50 34 116 36" fill="none" stroke="var(--color-edge)" strokeWidth="2" />
        <rect x="-4" y="-4" width="8" height="8" fill="var(--color-signal)">
          <animateMotion dur="1.1s" repeatCount="indefinite">
            <mpath href="#loading-curve" />
          </animateMotion>
        </rect>
      </svg>
      <span className="label">{label}</span>
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="border-y border-line py-14 text-center">
      <p className="display text-3xl">{title}</p>
      {children && <div className="mx-auto mt-3 max-w-md text-mute">{children}</div>}
    </div>
  );
}

export function ErrorState({ message, onRetry, children }: { message: string; onRetry?: () => void; children?: ReactNode }) {
  return (
    <div className="border-y border-bad/40 py-12 text-center" role="alert">
      <p className="label !text-bad">Something went wrong</p>
      <p className="mx-auto mt-3 max-w-md text-lg">{message}</p>
      <div className="mt-6 flex justify-center gap-3">
        {onRetry && <Button onClick={onRetry}>Try again</Button>}
        {children}
      </div>
    </div>
  );
}
