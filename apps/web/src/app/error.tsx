'use client';

import { ErrorState } from '@/components/ui/States';

export default function RouteError({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="mx-auto max-w-2xl px-4 py-16">
      <ErrorState message="This screen hit a problem. Your game is safe on the server." onRetry={reset} />
    </main>
  );
}
