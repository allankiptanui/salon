'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { fmtTime } from '@/lib/salon/dates';
import { useToast } from '@/components/ui/toast';

export function CustomerReschedule({ appointmentId, manager = false }: { appointmentId: string; manager?: boolean }) {
  const [date, setDate] = useState('');
  const [slots, setSlots] = useState<string[]>([]);
  const [slot, setSlot] = useState('');
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  const { toast } = useToast();

  async function load(next: string) {
    setDate(next); setSlots([]); setSlot('');
    if (!next) return;
    setLoading(true);
    try {
      const response = await fetch('/api/v1/salon/appointments/' + appointmentId + '/reschedule-slots?date=' + encodeURIComponent(next), { cache: 'no-store' });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        toast(result.error?.message ?? 'Could not load available times.', 'error');
        return;
      }
      setSlots(Array.isArray(result.data) ? result.data : []);
    } catch {
      toast('Network error. Available times could not be loaded.', 'error');
    } finally {
      setLoading(false);
    }
  }

  async function save() {
    if (!slot || busy) return;
    setBusy(true);
    try {
      const response = await fetch('/api/v1/salon/appointments/' + appointmentId + '/reschedule', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ startsAt: slot, reason: manager ? 'Manager rescheduled appointment' : 'Customer requested a new appointment time' })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        toast(result.error?.message ?? 'Could not reschedule. Choose another time.', 'error');
        if (response.status === 409) void load(date);
        return;
      }
      toast('Appointment rescheduled. The customer, stylist and calendar have been notified.');
      setSlots([]); setSlot(''); setDate('');
      router.refresh();
    } catch {
      toast('Network error. The appointment was not rescheduled; please try again.', 'error');
    } finally {
      setBusy(false);
    }
  }

  const minDate = new Date().toLocaleDateString('en-CA');
  return <details className="mt-3 border-t border-line pt-3">
    <summary className="cursor-pointer text-sm font-medium">Request a different time</summary>
    <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
      <label className="text-sm">New date
        <input className="field mt-1" type="date" min={minDate} value={date} onChange={event => void load(event.target.value)} />
      </label>
      <label className="text-sm">Available time
        <select className="field mt-1" value={slot} onChange={event => setSlot(event.target.value)} disabled={loading || !slots.length}>
          <option value="">{loading ? 'Loading times…' : slots.length ? 'Choose a time' : 'No times loaded'}</option>
          {slots.map(time => <option key={time} value={time}>{fmtTime(time)}</option>)}
        </select>
      </label>
      <button type="button" className="btn-ghost" disabled={!slot || busy || loading} onClick={save}>{busy ? 'Saving…' : 'Confirm new time'}</button>
    </div>
    {date && !loading && !slots.length && <p className="mt-2 text-xs text-muted">No available times were returned for this date. Try another date.</p>}
  </details>;
}
