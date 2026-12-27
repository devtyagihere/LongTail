'use client';

import { TIERS, type TierId } from '@longtail/shared';
import { animate, motion, useReducedMotion } from 'framer-motion';
import { useEffect, useState } from 'react';
import { tierColor } from '@/lib/format';

/** Zone boundaries along the x axis, herd on the left, longtail on the right. */
const EDGES = [0, 0.15, 0.3, 0.47, 0.64, 0.82, 1];

/** Height of the distribution at x, from 0 to 1. */
const height = (x: number) => 0.075 + 0.925 * Math.exp(-3.4 * x);

const HEADROOM = 0.14;
const px = (x: number) => x * 1000;
const py = (h: number) => 100 - h * (100 * (1 - HEADROOM));

const curvePath = (from: number, to: number) => {
  const steps = Math.max(8, Math.round((to - from) * 90));
  return Array.from({ length: steps + 1 }, (_, i) => {
    const x = from + ((to - from) * i) / steps;
    return `${i === 0 ? 'M' : 'L'}${px(x).toFixed(1)} ${py(height(x)).toFixed(2)}`;
  }).join(' ');
};

const zoneCentre = (tier: TierId) => (EDGES[tier - 1]! + EDGES[tier]!) / 2;

export interface CurveMarker {
  id: string;
  tier: TierId;
  label?: string;
  color?: string;
}

/** Slides down the curve from the crowded end to its place. */
function Marker({ marker, index, total }: { marker: CurveMarker; index: number; total: number }) {
  const reduced = useReducedMotion();
  const zone = EDGES[marker.tier]! - EDGES[marker.tier - 1]!;
  // Spread markers that share a zone.
  const target = zoneCentre(marker.tier) + (total > 1 ? (index / (total - 1) - 0.5) * zone * 0.72 : 0);
  const [x, setX] = useState(reduced ? target : 0.02);

  useEffect(() => {
    if (reduced) return setX(target);
    const controls = animate(0.02, target, { duration: 0.5 + target * 0.8, ease: [0.2, 0.7, 0.2, 1], onUpdate: setX });
    return () => controls.stop();
  }, [target, reduced]);

  const bottom = 100 - py(height(x));
  const color = marker.color ?? tierColor(marker.tier);
  return (
    <div className="absolute" style={{ left: `${x * 100}%`, bottom: `${bottom}%` }}>
      <div className="absolute -top-[5px] -left-[6px] h-3 w-3 border-2 border-ink" style={{ background: color }} />
      {marker.label && (
        <span
          className={`absolute bottom-3 whitespace-nowrap bg-raise px-1.5 py-0.5 text-xs font-medium ${x > 0.82 ? 'right-0' : x < 0.12 ? 'left-0' : '-translate-x-1/2'}`}
          style={{ marginBottom: (index % 3) * 18, borderBottom: `2px solid ${color}` }}
        >
          {marker.label}
        </span>
      )}
    </div>
  );
}

interface Props {
  markers?: CurveMarker[];
  /** Number of listed answers per tier, drawn as a dot plot. */
  counts?: Partial<Record<TierId, number>>;
  activeTier?: TierId | null;
  /** Plot height in pixels. */
  plot?: number;
  labels?: boolean;
}

export function Curve({ markers = [], counts, activeTier = null, plot = 140, labels = true }: Props) {
  return (
    <figure className="w-full select-none" aria-label="Rarity curve: common answers on the left, rare answers on the right">
      <div className="relative border-b border-edge" style={{ height: plot }}>
        <svg className="absolute inset-0 h-full w-full" viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden>
          {TIERS.map((tier, i) => {
            const from = EDGES[i]!;
            const to = EDGES[i + 1]!;
            const active = activeTier === tier.id;
            return (
              <g key={tier.id}>
                <motion.path
                  d={`${curvePath(from, to)} L${px(to)} 100 L${px(from)} 100 Z`}
                  fill={tierColor(tier.id)}
                  initial={false}
                  animate={{ fillOpacity: active ? 0.55 : activeTier ? 0.07 : 0.14 }}
                />
                {i > 0 && (
                  <line x1={px(from)} x2={px(from)} y1={py(height(from))} y2={100} stroke="var(--color-line)" vectorEffect="non-scaling-stroke" />
                )}
              </g>
            );
          })}
          <motion.path
            d={curvePath(0, 1)}
            fill="none"
            stroke="var(--color-bone)"
            strokeWidth="2"
            vectorEffect="non-scaling-stroke"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 0.9, ease: 'easeOut' }}
          />
        </svg>

        {counts && (
          <div className="absolute inset-0 flex items-end" aria-hidden>
            {TIERS.map((tier, i) => (
              <div key={tier.id} className="flex flex-wrap-reverse content-start justify-center gap-[3px] px-1 pb-1.5" style={{ width: `${(EDGES[i + 1]! - EDGES[i]!) * 100}%` }}>
                {Array.from({ length: Math.min(counts[tier.id] ?? 0, 36) }, (_, n) => (
                  <motion.span
                    key={n}
                    className="h-[5px] w-[5px]"
                    style={{ background: tierColor(tier.id) }}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 0.9, y: 0 }}
                    transition={{ delay: 0.25 + i * 0.06 + n * 0.008 }}
                  />
                ))}
              </div>
            ))}
          </div>
        )}

        {markers.map((marker) => {
          const sharing = markers.filter((m) => m.tier === marker.tier);
          return <Marker key={marker.id} marker={marker} index={sharing.indexOf(marker)} total={sharing.length} />;
        })}
      </div>

      {labels && (
        <figcaption className="flex pt-1.5">
          {TIERS.map((tier, i) => (
            <div key={tier.id} className="overflow-hidden text-center" style={{ width: `${(EDGES[i + 1]! - EDGES[i]!) * 100}%` }}>
              <div className={`label hidden truncate sm:block ${activeTier === tier.id ? '!text-bone' : ''}`}>{tier.name}</div>
              <div className="num text-xs" style={{ color: tierColor(tier.id) }}>
                {tier.points}
              </div>
            </div>
          ))}
        </figcaption>
      )}
    </figure>
  );
}
