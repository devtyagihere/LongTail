import type { Avatar as AvatarValue, AvatarShape } from '@longtail/shared';

const stroke = { fill: 'none', stroke: '#0e0e10', strokeWidth: 3.2, strokeLinecap: 'square' as const };
const solid = { fill: '#0e0e10' };

const GLYPHS: Record<AvatarShape, React.ReactNode> = {
  orbit: (<><circle cx="16" cy="16" r="5" {...solid} /><ellipse cx="16" cy="16" rx="12" ry="6" transform="rotate(-28 16 16)" {...stroke} /></>),
  prism: (<><path d="M16 5 L28 26 H4 Z" {...stroke} /><path d="M16 5 L16 26" {...stroke} /></>),
  spark: <path d="M16 3 L19 13 L29 16 L19 19 L16 29 L13 19 L3 16 L13 13 Z" {...solid} />,
  wave: (<><path d="M4 12 q6 -7 12 0 t12 0" {...stroke} /><path d="M4 21 q6 -7 12 0 t12 0" {...stroke} /></>),
  bolt: <path d="M18 3 L7 18 H15 L13 29 L25 13 H17 Z" {...solid} />,
  seed: (<><path d="M16 4 C26 13 25 28 16 28 C7 28 6 13 16 4 Z" {...solid} /></>),
  comet: (<><circle cx="21" cy="11" r="6" {...solid} /><path d="M15 14 L4 25 M18 18 L11 27 M13 10 L5 16" {...stroke} /></>),
  knot: (<><rect x="5" y="5" width="15" height="15" {...stroke} /><rect x="12" y="12" width="15" height="15" {...stroke} /></>),
  peak: (<><path d="M3 26 L12 9 L17 18 L21 12 L29 26 Z" {...solid} /></>),
  ring: (<><path d="M22 7 A11 11 0 1 1 10 7" {...stroke} strokeWidth={5} /><rect x="13.5" y="3" width="5" height="5" {...solid} /></>),
  leaf: (<><path d="M5 27 C5 12 13 5 27 5 C27 20 19 27 5 27 Z" {...stroke} /><path d="M6 26 L20 12" {...stroke} /></>),
  dice: (<><rect x="5" y="5" width="22" height="22" {...stroke} /><circle cx="11" cy="11" r="2.6" {...solid} /><circle cx="16" cy="16" r="2.6" {...solid} /><circle cx="21" cy="21" r="2.6" {...solid} /></>),
};

export function Avatar({ avatar, size = 32, dim = false }: { avatar: AvatarValue; size?: number; dim?: boolean }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      aria-hidden
      className={`shrink-0 transition-opacity ${dim ? 'opacity-35 grayscale' : ''}`}
    >
      <rect width="32" height="32" rx="3" fill={avatar.color} />
      <g transform="translate(3.2 3.2) scale(0.8)">{GLYPHS[avatar.shape]}</g>
    </svg>
  );
}
