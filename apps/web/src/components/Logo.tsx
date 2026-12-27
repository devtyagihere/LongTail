export function Logo({ className = '' }: { className?: string }) {
  return (
    <span className={`inline-flex items-end gap-1.5 ${className}`}>
      <svg width="26" height="24" viewBox="0 0 26 24" aria-hidden>
        <path d="M2 2 C4 16 10 20 24 21" fill="none" stroke="currentColor" strokeWidth="3" />
        <rect x="18" y="12" width="6" height="6" fill="var(--color-signal)" />
      </svg>
      <span className="display text-2xl leading-none">Longtail</span>
    </span>
  );
}
