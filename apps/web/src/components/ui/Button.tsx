import type { ButtonHTMLAttributes, Ref } from 'react';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

const base =
  'inline-flex items-center justify-center gap-2 rounded-[3px] font-semibold whitespace-nowrap select-none ' +
  'transition-[transform,box-shadow,background-color,border-color,color,opacity] duration-100 disabled:opacity-45';

const variants: Record<ButtonVariant, string> = {
  // A solid key that travels down when pressed.
  primary:
    'bg-signal text-ink shadow-[4px_4px_0_0_var(--color-signal-deep)] enabled:hover:bg-[#ff6e4d] ' +
    'enabled:active:translate-x-[3px] enabled:active:translate-y-[3px] enabled:active:shadow-[1px_1px_0_0_var(--color-signal-deep)]',
  secondary: 'border border-edge text-bone enabled:hover:border-bone enabled:active:translate-y-px',
  ghost: 'text-mute enabled:hover:text-bone',
  danger: 'border border-bad/50 text-bad enabled:hover:bg-bad enabled:hover:text-ink',
};

const sizes: Record<ButtonSize, string> = {
  sm: 'h-8 px-3 text-sm',
  md: 'h-11 px-5 text-[0.95rem]',
  lg: 'h-14 px-8 text-lg',
};

export const buttonClass = (variant: ButtonVariant = 'primary', size: ButtonSize = 'md', extra = '') =>
  `${base} ${variants[variant]} ${sizes[size]} ${extra}`;

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  busy?: boolean;
  ref?: Ref<HTMLButtonElement>;
}

export function Button({ variant = 'primary', size = 'md', busy = false, className = '', children, disabled, ...rest }: Props) {
  return (
    <button type="button" {...rest} disabled={disabled || busy} aria-busy={busy || undefined} className={buttonClass(variant, size, className)}>
      {busy ? <span className="blink">● ● ●</span> : children}
    </button>
  );
}
