import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireRole } from '@/lib/session';
import { admin } from '@/lib/supabase/admin';
import { PageHeader } from '@/components/ui/page-header';
import { PrintReceiptButton } from '@/components/print-receipt-button';
import { kes } from '@/lib/salon/format';
import { fmtDateTime } from '@/lib/salon/dates';

export const dynamic = 'force-dynamic';

export default async function CashReceiptPage({ params }: { params: Promise<{ role: string; id: string }> }) {
  const { role, id } = await params;
  const session = await requireRole(['customer','receptionist','manager','admin']);
  if (role !== session.role) notFound();
  const db = admin();
  const { data: payment, error } = await db.from('salon_payments')
    .select('id,salon_id,branch_id,appointment_id,customer_id,provider,status,amount,amount_received,change_due,receipt_number,created_at,completed_at,collected_by')
    .eq('id',id).eq('salon_id',session.salonId).maybeSingle();
  if (error || !payment || payment.provider !== 'cash' || !payment.receipt_number) notFound();
  if (session.role === 'customer' && payment.customer_id !== session.userId) notFound();
  if (session.role !== 'customer' && !session.branchIds.includes(payment.branch_id)) notFound();

  const [{ data: appointment }, { data: branch }, { data: customer }, { data: collector }] = await Promise.all([
    db.from('appointments').select('id,starts_at,ends_at,service_id').eq('id',payment.appointment_id).eq('salon_id',session.salonId).maybeSingle(),
    db.from('salon_branches').select('name,address,phone').eq('id',payment.branch_id).eq('salon_id',session.salonId).maybeSingle(),
    db.from('profiles').select('full_name,email,phone').eq('id',payment.customer_id).maybeSingle(),
    payment.collected_by ? db.from('profiles').select('full_name').eq('id',payment.collected_by).maybeSingle() : Promise.resolve({data:null})
  ]);
  const { data: service } = appointment ? await db.from('salon_services').select('name').eq('id',appointment.service_id).eq('salon_id',session.salonId).maybeSingle() : {data:null};
  return <>
    <PageHeader title="Cash receipt" description="Digital payment record and printable customer receipt." actions={<div className="flex gap-2"><Link href={`/app/${role}/appointments`} className="btn-ghost print:hidden">Back</Link><PrintReceiptButton /></div>} />
    <article className="mx-auto mt-5 max-w-2xl rounded-2xl border border-line bg-card p-6 print:border-0 print:shadow-none">
      <div className="border-b border-dashed border-line pb-5 text-center">
        <p className="text-xs uppercase tracking-[0.2em] text-muted">Lilland Salon</p>
        <h1 className="mt-2 font-display text-2xl font-semibold">Cash payment receipt</h1>
        <p className="mt-2 text-sm text-muted">{branch?.name ?? 'Salon branch'}</p>
        {branch?.address && <p className="text-xs text-muted">{branch.address}</p>}
        {branch?.phone && <p className="text-xs text-muted">{branch.phone}</p>}
      </div>
      <div className="grid gap-3 border-b border-dashed border-line py-5 sm:grid-cols-2">
        <div><p className="text-xs text-muted">Receipt number</p><p className="font-semibold">{payment.receipt_number}</p></div>
        <div><p className="text-xs text-muted">Date and time</p><p className="font-medium">{fmtDateTime(payment.completed_at ?? payment.created_at)}</p></div>
        <div><p className="text-xs text-muted">Customer</p><p className="font-medium">{customer?.full_name ?? 'Customer'}</p><p className="text-xs text-muted">{customer?.phone ?? customer?.email ?? ''}</p></div>
        <div><p className="text-xs text-muted">Collected by</p><p className="font-medium">{collector?.full_name ?? 'Salon cashier'}</p></div>
        <div><p className="text-xs text-muted">Service</p><p className="font-medium">{service?.name ?? 'Salon service'}</p></div>
        <div><p className="text-xs text-muted">Booking reference</p><p className="font-medium">#{payment.appointment_id.slice(0,8).toUpperCase()}</p>{appointment?.starts_at && <p className="text-xs text-muted">{fmtDateTime(appointment.starts_at)}</p>}</div>
      </div>
      <div className="space-y-3 py-5 text-sm">
        <div className="flex justify-between gap-3"><span>Cash received</span><strong>{kes(payment.amount_received ?? payment.amount)}</strong></div>
        <div className="flex justify-between gap-3"><span>Change returned</span><strong>{kes(payment.change_due ?? 0)}</strong></div>
        <div className="flex justify-between gap-3 border-t border-line pt-3 text-base"><span>Applied to appointment</span><strong>{kes(payment.amount)}</strong></div>
        <p className="text-xs text-muted">Payment status: {payment.status}. Payment method: Cash (KES).</p>
      </div>
      <div className="border-t border-dashed border-line pt-5 text-center">
        <p className="font-medium">Thank you for choosing Lilland Salon.</p>
        <p className="mt-1 text-xs text-muted">Keep this receipt for your records. This is a system-generated receipt.</p>
      </div>
    </article>
  </>;
}
