'use client';

import confetti from 'canvas-confetti';

const COLORS = ['#ff5a36', '#ffc53d', '#3ddc97', '#5ac8fa', '#b497ff', '#eeeadf'];

export function celebrate(): void {
  const options = { colors: COLORS, disableForReducedMotion: true, shapes: ['square' as const], scalar: 0.9 };
  void confetti({ ...options, particleCount: 110, spread: 75, startVelocity: 48, origin: { x: 0.5, y: 0.7 } });
  setTimeout(() => {
    void confetti({ ...options, particleCount: 60, angle: 60, spread: 60, origin: { x: 0, y: 0.75 } });
    void confetti({ ...options, particleCount: 60, angle: 120, spread: 60, origin: { x: 1, y: 0.75 } });
  }, 260);
}
