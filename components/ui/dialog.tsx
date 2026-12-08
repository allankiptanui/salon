'use client';
import { useEffect, useId, useRef } from 'react';

// Built on the native <dialog> element: focus is trapped, Escape closes, the page behind is inert,
// and focus returns to the button that opened it. No dependency needed.
export function Dialog({ open, onClose, labelledBy, describedBy, variant = 'center', children, closeOnBackdrop = true }: {
  open: boolean; onClose: () => void; labelledBy: string; describedBy?: string; variant?: 'center' | 'drawer' | 'full'; children: React.ReactNode; closeOnBackdrop?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) { d.showModal(); document.body.style.overflow = 'hidden'; }
    if (!open && d.open) d.close();
    return () => { document.body.style.overflow = ''; };
  }, [open]);

  const cls = variant === 'full'
    ? 'm-auto max-h-[94dvh] w-[min(96vw,1100px)] max-w-none overflow-visible border-0 bg-transparent p-0 shadow-none open:animate-pop'
    : variant === 'drawer'
    ? 'm-0 mr-auto h-dvh max-h-none w-[min(88vw,22rem)] max-w-none overflow-x-hidden overflow-y-auto overscroll-contain rounded-none rounded-r-3xl border-0 border-r border-line bg-card p-0 shadow-lifted open:animate-drawer'
    : 'm-auto w-[calc(100%-2rem)] max-w-md rounded-3xl border border-line bg-card p-0 shadow-lifted open:animate-pop';

  return (
    <dialog ref={ref} aria-labelledby={labelledBy} aria-describedby={describedBy} className={cls} onClose={onClose}
      onClick={(e) => { if (closeOnBackdrop && e.target === ref.current) onClose(); }}>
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
