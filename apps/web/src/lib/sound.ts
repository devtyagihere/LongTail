'use client';

/** Every sound is synthesised, so there are no audio files to download. */
import type { TierId } from '@longtail/shared';
import { getPrefs } from './prefs';

let context: AudioContext | null = null;

function audio(): AudioContext | null {
  if (typeof window === 'undefined' || getPrefs().muted) return null;
  // Browsers refuse audio until the player has interacted with the page.
  if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return null;
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  context ??= new Ctor();
  if (context.state === 'suspended') void context.resume();
  return context;
}

/** Browsers only allow audio after a gesture, so wake the context on the first one. */
export function unlockAudio(): void {
  audio();
}

function tone(
  freq: number,
  { at = 0, length = 0.12, type = 'sine' as OscillatorType, volume = 0.12, to = 0 } = {},
): void {
  const ctx = audio();
  if (!ctx) return;
  const start = ctx.currentTime + at;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  if (to) osc.frequency.exponentialRampToValueAtTime(to, start + length);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
  osc.connect(gain).connect(ctx.destination);
  osc.start(start);
  osc.stop(start + length + 0.02);
}

function noise(length: number, { from = 3000, to = 200, volume = 0.18 } = {}): void {
  const ctx = audio();
  if (!ctx) return;
  const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * length), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(from, ctx.currentTime);
  filter.frequency.exponentialRampToValueAtTime(to, ctx.currentTime + length);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(volume, ctx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + length);
  source.connect(filter).connect(gain).connect(ctx.destination);
  source.start();
}

export const sfx = {
  tick: () => tone(1250, { length: 0.05, type: 'square', volume: 0.05 }),
  count: () => tone(440, { length: 0.11, type: 'triangle' }),
  go: () => tone(880, { length: 0.22, type: 'triangle' }),
  /** Rarer answers ring higher and longer. */
  accept(tier: TierId) {
    const scale = [392, 440, 523, 587, 698, 784];
    const base = scale[tier - 1]!;
    tone(base, { length: 0.14, type: 'triangle' });
    tone(base * 1.5, { at: 0.09, length: 0.22, type: 'triangle' });
    if (tier >= 5) tone(base * 2, { at: 0.18, length: 0.34, type: 'sine' });
    if (tier === 6) tone(base * 3, { at: 0.28, length: 0.5, type: 'sine', volume: 0.09 });
  },
  reject: () => tone(180, { length: 0.16, type: 'sawtooth', volume: 0.07, to: 110 }),
  lock: () => tone(660, { length: 0.07, type: 'square', volume: 0.05 }),
  reveal: () => noise(0.45, { from: 600, to: 4000, volume: 0.07 }),
  join: () => tone(587, { length: 0.1, to: 880 }),
  pass: () => tone(500, { length: 0.09, to: 900, type: 'triangle' }),
  pop() {
    noise(0.6, { from: 2400, to: 80, volume: 0.3 });
    tone(120, { length: 0.45, type: 'sine', volume: 0.25, to: 40 });
  },
  win() {
    [523, 659, 784, 1047].forEach((f, i) => tone(f, { at: i * 0.11, length: 0.32, type: 'triangle' }));
  },
  finish: () => [440, 554, 659].forEach((f, i) => tone(f, { at: i * 0.1, length: 0.25, type: 'triangle' })),
};
