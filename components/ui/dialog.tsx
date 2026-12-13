'use client';
import { useEffect, useId, useRef } from 'react';

// Centered and full-screen dialogs use the native dialog element.
export function Dialog({ open, onClose, labelledBy, describedBy, variant = 'center', children, closeOnBackdrop = true }: {
  open: boolean; onClose: () => void; labelledBy: string; describedBy?: string; variant?: 'center' | 'drawer' | 'full'; children: React.ReactNode; closeOnBackdrop?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (variant === 'drawer' || !ref.current) return;
    const d = ref.current;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
    return () => { if (d.open) d.close(); };
  }, [open, variant]);

  // A fixed-position drawer avoids native <dialog> top-layer sizing/positioning quirks
  // that can leave an empty, viewport-sized panel over the page on mobile browsers.
  useEffect(() => {
    if (variant !== 'drawer' || !open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose, variant]);

  if (variant === 'drawer') {
    if (!open) return null;
    return (
      <div className="fixed inset-0 z-[100] flex" data-dialog-drawer>
        <button type="button" aria-label="Close menu" tabIndex={-1}
          className="absolute inset-0 h-full w-full cursor-default bg-black/50 backdrop-blur-[2px]"
          onClick={() => { if (closeOnBackdrop) onClose(); }} />
        <aside role="dialog" aria-modal="true" aria-labelledby={labelledBy} aria-describedby={describedBy}
          className="relative z-[1] ml-0 flex h-[100dvh] max-h-[100dvh] w-[min(82vw,18rem)] max-w-[18rem] shrink-0 flex-col overflow-y-auto overscroll-contain rounded-r-2xl border-r border-line bg-card p-0 shadow-lifted animate-drawer">
          {children}
        </aside>
      </div>
    );
  }

  const cls = variant === 'full'
    ? 'm-auto max-h-[94dvh] w-[min(96vw,1100px)] max-w-none overflow-visible border-0 bg-transparent p-0 shadow-none open:animate-pop'
    : 'm-auto w-[calc(100%-2rem)] max-w-md rounded-3xl border border-line bg-card p-0 shadow-lifted open:animate-pop';

  return (
    <dialog ref={ref} aria-labelledby={labelledBy} aria-describedby={describedBy} className={cls}
      onClose={onClose} onClick={(e) => { if (closeOnBackdrop && e.target === ref.current) onClose(); }}>
      {open ? children : null}
    </dialog>
  );
}

export function ConfirmDialog({ open, title, description, confirmLabel = 'Confirm', cancelLabel = 'Go back', danger = false, busy = false, onConfirm, onCancel, children }: {
  open: boolean; title: string; description?: string; confirmLabel?: string; cancelLabel?: string;
  danger?: boolean; busy?: boolean; onConfirm: () => void; onCancel: () => void; children?: React.ReactNode;
}) {
  const id = useId();
  const descriptionId = useId();
  return (
    <Dialog open={open} onClose={onCancel} labelledBy={id} describedBy={description ? descriptionId : undefined}>
      <div className="p-6">
        <h3 id={id} className="font-display text-2xl font-semibold">{title}</h3>
        {description && <p id={descriptionId} className="mt-2 text-sm text-muted">{description}</p>}
        {children}
        <div className="mt-6 flex justify-end gap-2">
          <button type="button" className="btn-ghost" onClick={onCancel} disabled={busy}>{cancelLabel}</button>
          <button type="button" className={danger ? 'btn btn-danger' : 'btn'} onClick={onConfirm} disabled={busy}>{busy ? 'Working…' : confirmLabel}</button>
        </div>
      </div>
    </Dialog>
  );
}
