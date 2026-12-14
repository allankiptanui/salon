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
  familyMemberId: z.string().uuid().optional(),
  notes: z.string().trim().max(500).optional()
});

export const statusBody = z.object({
  status: z.enum(['confirmed', 'arrived', 'waiting', 'in_service', 'completed', 'cancelled', 'no_show']),
  reason: z.string().trim().max(500).optional()
});

export const pageQuery = z.object({
  page: z.coerce.number().int().min(1).max(1000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20)
});

// maps database exception names to HTTP responses
// NOTE: dbFail() matches by substring in insertion order, so specific codes must precede generic ones like 'not_found'.
export const DB_ERRORS: Record<string, { status: number; message: string }> = {
  insufficient_stock: { status: 409, message: 'There is not enough stock at that location for this operation.' },
  idempotency_conflict: { status: 409, message: 'That request key was already used for a different operation. Start the operation again.' },
  idempotency_in_progress: { status: 409, message: 'That operation is still being processed. Please wait a moment.' },
  invalid_idempotency_key: { status: 400, message: 'The request key is invalid. Start the operation again.' },
  invalid_quantity: { status: 400, message: 'Enter a valid quantity (up to 3 decimal places).' },
  invalid_unit_cost: { status: 400, message: 'Enter a valid unit cost.' },
  invalid_movement_type: { status: 400, message: 'That stock operation type is not supported.' },
  reason_required: { status: 400, message: 'A reason of at least 3 characters is required for this operation.' },
  unit_cost_required: { status: 400, message: 'A unit cost is required to add stock to this product.' },
  location_not_found: { status: 404, message: 'That stock location was not found.' },
  product_not_found: { status: 404, message: 'That product was not found.' },
  product_inactive: { status: 409, message: 'This product is archived. Restore it before adding stock.' },
  opening_already_recorded: { status: 409, message: 'An opening balance already exists for this product and location. Use a stock adjustment instead.' },
  same_location: { status: 400, message: 'Choose two different locations for a transfer.' },
  inventory_unit_locked: { status: 409, message: 'The unit cannot be changed once the product has stock history.' },
  slot_unavailable: { status: 409, message: 'That time is no longer available. Please pick another.' },
  service_unavailable: { status: 404, message: 'Service not available.' },
  forbidden: { status: 403, message: 'You are not allowed to do that.' },
  authority_required: { status: 403, message: 'This action requires salon owner authority.' },
  approval_not_pending: { status: 409, message: 'This approval request has already been decided.' },
  cannot_self_approve: { status: 409, message: 'You cannot approve your own request.' },
  unsupported_approval_action: { status: 400, message: 'This approval action is not supported yet.' },
  branch_in_use: { status: 409, message: 'Resolve active stylists and future appointments before deactivating this branch.' },
  not_found: { status: 404, message: 'Not found.' },
  invalid_transition: { status: 409, message: 'That status change is not allowed.' },
  deposit_required: { status: 409, message: 'Receive the required deposit before confirming this booking.' },
  full_payment_required: { status: 409, message: 'Record the full remaining balance before completing this service.' },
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
  hours: z.array(z.object({ weekday: z.number().int().min(0).max(6), start: hhmm, end: hhmm })).max(7),
  serviceChangeReason: z.string().trim().max(200).optional()
}).refine((b) => new Set(b.hours.map((h) => h.weekday)).size === b.hours.length, 'duplicate weekday')
  .refine((b) => b.hours.every((h) => h.end > h.start), 'end after start');

export const rangeQuery = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
}).refine((r) => r.to >= r.from, 'to before from')
  .refine((r) => (Date.parse(r.to) - Date.parse(r.from)) / 86400000 <= 366, 'range too long');

export const userPatch = z.object({
  role: z.enum(['customer', 'staff', 'receptionist', 'manager', 'admin']).optional(),
  suspended: z.boolean().optional()
}).refine((b) => b.role !== undefined || b.suspended !== undefined, 'nothing to change');

export const settingsBody = z.object({
  salon_name: z.string().trim().min(1).max(120),
  salon_phone: z.string().trim().max(120),
  salon_address: z.string().trim().max(120),
  opening_hours: z.string().trim().max(200).default(''),
  lead_minutes: z.number().int().min(0).max(1440),
  cancel_hours: z.number().int().min(0).max(72),
  deposit_percent: z.number().int().min(1).max(100).default(30),
  payment_hold_minutes: z.number().int().min(1).max(60).default(10),
  manager_refund_limit: z.number().int().min(0).max(1000000).default(0),
  policy_reason: z.string().trim().max(1000).optional().default('')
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
