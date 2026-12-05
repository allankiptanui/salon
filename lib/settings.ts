import { admin } from '@/lib/supabase/admin';

export type SalonSettings = { salonName: string; phone: string; address: string; openingHours: string; leadMinutes: number; cancelHours: number };

// Operational settings (editable by admins). Falls back to safe defaults if the table is empty.
export async function getSettings(): Promise<SalonSettings> {
  const { data } = await admin().from('salon_settings').select('key,value');
  const m = new Map<string, string>((data ?? []).map((r: any) => [r.key, r.value]));
  const num = (k: string, d: number) => (/^\d+$/.test(m.get(k) ?? '') ? Number(m.get(k)) : d);
  return {
    salonName: m.get('salon_name') || 'Lilland Salon', phone: m.get('salon_phone') ?? '', address: m.get('salon_address') ?? '', openingHours: m.get('opening_hours') ?? '',
    leadMinutes: num('lead_minutes', 60), cancelHours: num('cancel_hours', 2)
  };
}
