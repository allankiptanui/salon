import { admin } from '@/lib/supabase/admin';

export type SalonSettings = { salonName: string; phone: string; address: string; openingHours: string; leadMinutes: number; cancelHours: number; depositPercent: number; paymentHoldMinutes: number; managerRefundLimit: number };

// Settings are always scoped to an explicit salon. Never read the whole table:
// salon_settings is keyed by (salon_id, key) for multi-tenant installations.
export async function getSettings(salonId: string): Promise<SalonSettings> {
  const { data, error } = await admin().from('salon_settings').select('key,value').eq('salon_id', salonId);
  if (error) throw new Error('salon_settings_unavailable');
  const m = new Map<string, string>((data ?? []).map((r: any) => [r.key, r.value]));
  const num = (k: string, d: number) => (/^\d+$/.test(m.get(k) ?? '') ? Number(m.get(k)) : d);
  return {
    salonName: m.get('salon_name') || 'Lilland Salon', phone: m.get('salon_phone') ?? '', address: m.get('salon_address') ?? '', openingHours: m.get('opening_hours') ?? '',
    leadMinutes: num('lead_minutes', 60), cancelHours: num('cancel_hours', 2),
    depositPercent: num('deposit_percent', 30), paymentHoldMinutes: num('payment_hold_minutes', 10),
    managerRefundLimit: num('manager_refund_limit', 0)
  };
}
