import type { GameMode, TierId } from '@longtail/shared';

export const tierColor = (tier: TierId | null | undefined): string =>
  tier ? `var(--color-${['herd', 'decoy', 'solid', 'scarce', 'cult', 'longtail'][tier - 1]})` : 'var(--color-edge)';

/** Literal hex values, for canvas drawing where CSS variables do not reach. */
export const TIER_HEX = ['#8c877f', '#f08cc8', '#4d94ff', '#3ddc97', '#ffd23f', '#ff5a36'];

export const MODE_NAMES: Record<GameMode, string> = {
  solo: 'Solo',
  custom: 'Custom',
  daily: 'Daily Challenge',
  practice: 'Practice',
  private: 'Private room',
  public: 'Public game',
};

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

export function formatDuration(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h > 0 ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}:${String(s).padStart(2, '0')}`;
}

export const ordinal = (n: number): string => {
  const suffix = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return `${n}${suffix[(v - 20) % 10] ?? suffix[v] ?? suffix[0]}`;
};
