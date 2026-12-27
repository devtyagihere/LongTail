'use client';

import { motion } from 'framer-motion';
import { useId, type ReactNode } from 'react';

/**
 * A captioned control. Wraps a native input in its <label>; pass `group` for
 * composite controls (which name themselves).
 */
export function Field({ label, hint, group = false, children }: { label: string; hint?: string; group?: boolean; children: ReactNode }) {
  const Tag = group ? 'div' : 'label';
  return (
    <Tag className="block space-y-2">
      <span className="flex items-baseline justify-between gap-3">
        <span className="label">{label}</span>
        {hint && (
          <span className="text-xs text-mute" aria-hidden={!group || undefined}>
            {hint}
          </span>
        )}
      </span>
      {children}
    </Tag>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  disabled,
  label,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  disabled?: boolean;
  label: string;
}) {
  const id = useId();
  return (
    <div role="radiogroup" aria-label={label} className="flex w-full border border-line">
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={active}
            disabled={disabled}
            onClick={() => onChange(option.value)}
            className={`relative flex-1 px-3 py-2 text-sm font-medium transition-colors ${
              active ? 'text-ink' : 'text-mute enabled:hover:text-bone'
            } ${disabled && !active ? 'opacity-50' : ''}`}
          >
            {active && <motion.span layoutId={`segment-${id}`} className="absolute inset-0 bg-bone" transition={{ duration: 0.18 }} />}
            <span className="relative">{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export function Stepper({
  value,
  min,
  max,
  step = 1,
  onChange,
  disabled,
  label,
  suffix = '',
}: {
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
  disabled?: boolean;
  label: string;
  suffix?: string;
}) {
  const button = 'h-10 w-11 text-xl leading-none text-mute enabled:hover:text-bone enabled:hover:bg-raise disabled:opacity-30';
  return (
    <div className="inline-flex items-center border border-line" role="group" aria-label={label}>
      <button type="button" className={button} disabled={disabled || value <= min} onClick={() => onChange(Math.max(min, value - step))} aria-label={`Less: ${label}`}>
        −
      </button>
      <output className="num w-16 text-center text-lg" aria-live="polite">
        {value}
        {suffix}
      </output>
      <button type="button" className={button} disabled={disabled || value >= max} onClick={() => onChange(Math.min(max, value + step))} aria-label={`More: ${label}`}>
        +
      </button>
    </div>
  );
}

export function Toggle({
  checked,
  onChange,
  disabled,
  label,
  description,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  label: string;
  description?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="flex w-full items-center justify-between gap-4 py-2 text-left disabled:opacity-60"
    >
      <span>
        <span className="block text-sm font-medium">{label}</span>
        {description && <span className="block text-xs text-mute">{description}</span>}
      </span>
      <span className={`relative h-6 w-11 shrink-0 border transition-colors ${checked ? 'border-signal bg-signal' : 'border-edge'}`}>
        <motion.span
          className={`absolute top-[3px] h-4 w-4 ${checked ? 'bg-ink' : 'bg-mute'}`}
          animate={{ left: checked ? 23 : 3 }}
          transition={{ type: 'spring', stiffness: 600, damping: 35 }}
        />
      </span>
    </button>
  );
}

export const inputClass =
  'w-full rounded-[3px] border border-line bg-panel px-3 py-2.5 text-bone placeholder:text-mute/60 ' +
  'focus:border-signal focus:outline-none disabled:opacity-60';
