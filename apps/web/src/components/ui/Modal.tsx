'use client';

import { useEffect, useRef, type ReactNode } from 'react';

/** Built on <dialog>, which traps focus and handles Escape natively. */
export function Modal({
  open,
  onClose,
  title,
  children,
  wide = false,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    else if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      className={`m-auto max-h-[90dvh] w-[calc(100%-1.5rem)] border border-edge bg-panel p-0 text-bone backdrop:bg-black/70 ${wide ? 'max-w-3xl' : 'max-w-lg'}`}
    >
      {open && (
        <div className="p-5 sm:p-7">
          <div className="mb-5 flex items-start justify-between gap-4">
            <h2 className="display text-3xl">{title}</h2>
            <button type="button" onClick={onClose} aria-label="Close" className="-mt-1 -mr-1 h-9 w-9 text-2xl text-mute hover:text-bone">
              ×
            </button>
          </div>
          {children}
        </div>
      )}
    </dialog>
  );
}
