import { z } from 'zod';

export const slotsQuery = z.object({
  branch: z.string().uuid(),
  service: z.string().uuid(),
  staff: z.string().uuid(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
});

export const bookBody = z.object({
  branchId: z.string().uuid(),
  serviceId: z.string().uuid(),
  staffId: z.string().uuid(),
  startsAt: z.string().datetime({ offset: true }),
  recipientAge: z.number().int().min(0).max(120),
  recipientName: z.string().trim().min(2).max(80),
  notes: z.string().trim().max(500).optional()
});

export const statusBody = z.object({
  status: z.enum(['confirmed', 'completed', 'cancelled', 'no_show'])
});

export const pageQuery = z.object({
  page: z.coerce.number().int().min(1).max(1000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20)
});

// maps database exception names to HTTP responses
export const DB_ERRORS: Record<string, { status: number; message: string }> = {
  slot_unavailable: { status: 409, message: 'That time is no longer available. Please pick another.' },
  service_unavailable: { status: 404, message: 'Service not available.' },
  invalid_recipient_details: { status: 400, message: 'Enter a valid recipient name and age.' },
  age_category_not_configured: { status: 409, message: 'The salon has not configured pricing for this recipient age.' },
  age_category_ambiguous: { status: 409, message: 'The salon age-pricing configuration needs attention. Please contact reception.' },
  child_service_price_not_configured: { status: 409, message: 'This service does not have a configured price for the selected age category.' },
  booking_price_snapshot_conflict: { status: 409, message: 'The booking could not save its price snapshot. Please try again.' },
  forbidden: { status: 403, message: 'You are not allowed to do that.' },
  not_found: { status: 404, message: 'Not found.' },
  invalid_transition: { status: 409, message: 'That status change is not allowed.' },
  invalid_hours: { status: 400, message: 'Working hours are invalid (end must be after start, one entry per day).' },
  unknown_service: { status: 400, message: 'One of the selected services does not exist.' },
  too_early: { status: 409, message: 'You can only mark an appointment completed or no-show after it has started.' },
  too_late_to_cancel: { status: 409, message: 'It is too close to the start time to cancel online. Please call the salon.' },
  cannot_change_self: { status: 409, message: 'You cannot change your own role or suspend yourself.' },
  last_admin: { status: 409, message: 'There must always be at least one active admin.' },
  has_future_appointments: { status: 409, message: 'This stylist has upcoming appointments. Cancel or complete them first.' },
  invalid_role: { status: 400, message: 'Unknown role.' },
  invalid_audience: { status: 400, message: 'Unknown audience.' },
  invalid_message: { status: 400, message: 'Title is required (max 80 characters), message max 500.' },
  invalid_setting: { status: 400, message: 'One of the settings is out of range.' }
};

export const profileBody = z.object({
  fullName: z.string().trim().min(1).max(80),
  phone: z.string().trim().max(20).optional().default('')
});

export const readBody = z.object({
  ids: z.array(z.string().uuid()).max(100).optional(),
  all: z.boolean().optional()
});

export const serviceBody = z.object({
  branchId: z.string().uuid().optional(),
  name: z.string().trim().min(1).max(80),
  description: z.string().trim().max(300).optional().default(''),
  durationMin: z.number().int().min(15).max(480).refine((n) => n % 15 === 0, 'multiple of 15'),
  price: z.number().int().min(0).max(1_000_000),
  active: z.boolean().optional().default(true)
});

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
export const staffBody = z.object({
  active: z.boolean(),
  serviceIds: z.array(z.string().uuid()).max(50),
  hours: z.array(z.object({ weekday: z.number().int().min(0).max(6), start: hhmm, end: hhmm })).max(7)
}).refine((b) => new Set(b.hours.map((h) => h.weekday)).size === b.hours.length, 'duplicate weekday')
  .refine((b) => b.hours.every((h) => h.end > h.start), 'end after start');

export const rangeQuery = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
}).refine((r) => r.to >= r.from, 'to before from')
  .refine((r) => (Date.parse(r.to) - Date.parse(r.from)) / 86400000 <= 366, 'range too long');

export const userPatch = z.object({
  role: z.enum(['customer', 'staff', 'manager', 'admin']).optional(),
  suspended: z.boolean().optional()
}).refine((b) => b.role !== undefined || b.suspended !== undefined, 'nothing to change');

export const settingsBody = z.object({
  salon_name: z.string().trim().min(1).max(120),
  salon_phone: z.string().trim().max(120),
  salon_address: z.string().trim().max(120),
  opening_hours: z.string().trim().max(200).default(''),
  lead_minutes: z.number().int().min(0).max(1440),
  cancel_hours: z.number().int().min(0).max(72)
});

export const broadcastBody = z.object({
  audience: z.enum(['customers', 'staff', 'managers', 'all']),
  title: z.string().trim().min(1).max(80),
  body: z.string().trim().max(500).optional().default('')
});

export const galleryPatch = z.object({
  alt: z.string().trim().max(160),
  caption: z.string().trim().max(160).optional().default('')
});
