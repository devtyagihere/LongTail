'use client';

import { useCountUp } from '@/lib/hooks';

export function CountUp({ value, from, duration }: { value: number; from?: number; duration?: number }) {
  return <>{useCountUp(value, duration, from)}</>;
}
