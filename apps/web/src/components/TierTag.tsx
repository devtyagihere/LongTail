import { tierById, type TierId } from '@longtail/shared';
import { tierColor } from '@/lib/format';

export function TierTag({ tier, points = false }: { tier: TierId | null; points?: boolean }) {
  return (
    <span className="label inline-flex items-center gap-1.5 !text-bone">
      <span className="h-2 w-2 shrink-0" style={{ background: tierColor(tier) }} aria-hidden />
      {tier ? tierById(tier).name : 'Missed'}
      {points && tier && <span className="text-mute">{tierById(tier).points}</span>}
    </span>
  );
}
