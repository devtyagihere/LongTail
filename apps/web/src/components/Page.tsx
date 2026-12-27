import type { ReactNode } from 'react';

/** Standard page frame: a heading over a hairline, then content. */
export function Page({
  title,
  eyebrow,
  actions,
  children,
  narrow = false,
}: {
  title: string;
  eyebrow?: string;
  actions?: ReactNode;
  children: ReactNode;
  narrow?: boolean;
}) {
  return (
    <main className={`mx-auto w-full px-4 pt-8 pb-20 sm:px-8 sm:pt-12 ${narrow ? 'max-w-3xl' : 'max-w-6xl'}`}>
      <header className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-line pb-5">
        <div>
          {eyebrow && <p className="label mb-2">{eyebrow}</p>}
          <h1 className="display text-5xl sm:text-6xl">{title}</h1>
        </div>
        {actions}
      </header>
      {children}
    </main>
  );
}
