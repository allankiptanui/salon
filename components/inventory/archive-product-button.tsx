'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ConfirmDialog } from '@/components/ui/dialog';
import { useToast } from '@/components/ui/toast';
import { inventoryApi } from './api';

export function ArchiveProductButton({ productId, name, active }: { productId: string; name: string; active: boolean }) {
  const router = useRouter();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  async function run() {
    setBusy(true);
    const r = await inventoryApi('PATCH', `/api/v1/salon/inventory/products/${productId}`, { active: !active });
    setBusy(false);
    setOpen(false);
    if (!r.ok) return toast(r.message, 'error');
    toast(active ? 'Product archived. Its history is kept.' : 'Product restored.');
    router.refresh();
  }
  return (
    <>
      <button type="button" className={active ? 'btn-ghost btn-sm' : 'btn btn-sm'} onClick={() => setOpen(true)}>{active ? 'Archive product' : 'Restore product'}</button>
      <ConfirmDialog open={open} busy={busy} danger={active} title={active ? `Archive “${name}”?` : `Restore “${name}”?`}
        description={active ? 'It will no longer appear for new stock, sales or service use. Existing stock, movements and reports are kept unchanged.' : 'It will be available for stock operations again.'}
        confirmLabel={active ? 'Archive' : 'Restore'} onConfirm={run} onCancel={() => setOpen(false)} />
    </>
  );
}
