import { z } from 'zod';

export const slotsQuery = z.object({
  service: z.string().uuid(),
  staff: z.string().uuid(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
});

export const bookBody = z.object({
  serviceId: z.string().uuid(),
  staffId: z.string().uuid(),
  startsAt: z.string().datetime({ offset: true }),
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
  forbidden: { status: 403, message: 'You are not allowed to do that.' },
  not_found: { status: 404, message: 'Not found.' },
  invalid_transition: { status: 409, message: 'That status change is not allowed.' },
  invalid_hours: { status: 400, message: 'Working hours are invalid (end must be after start, one entry per day).' },
  unknown_service: { status: 400, message: 'One of the selected services does not exist.' },
  too_early: { status: 409, message: 'You can only mark an appointment completed or no-show after it has started.' },
  too_late_to_cancel: { status: 409, message: 'Appointments can only be cancelled at least 2 hours before the start.' }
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
