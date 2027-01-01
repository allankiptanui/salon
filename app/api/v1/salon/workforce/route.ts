import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { fail, ok, authed, dbFail } from '@/lib/api';

const actionSchema = z.discriminatedUnion('action', [
  z.object({ action: z.enum(['clock_in','clock_out','break_end']), branchId: z.string().uuid().optional() }),
  z.object({ action: z.literal('break_start'), branchId: z.string().uuid().optional(), breakMinutes: z.union([z.literal(20), z.literal(40)]) }),
  z.object({ action: z.literal('break_return_request'), breakId: z.string().uuid(), requestType: z.enum(['customer','urgent']), reasonCode: z.enum(['customer_waiting','walk_in_waiting','appointment_arrived','queue_backlog','service_recovery','urgent_staffing_need','operational_emergency']), branchId: z.string().uuid().optional() }),
  z.object({ action: z.literal('break_return_response'), requestId: z.string().uuid(), decision: z.enum(['accepted','declined']) }),
  z.object({ action: z.literal('break_ready'), timeEntryId: z.string().uuid() }),
  z.object({ action: z.literal('break_correction_request'), breakId: z.string().uuid(), proposedEndedAt: z.string().datetime({ offset: true }), reason: z.string().trim().min(8).max(500) }),
  z.object({ action: z.literal('break_correction_review'), requestId: z.string().uuid(), decision: z.enum(['approved','rejected']), note: z.string().trim().max(500).default('') }),
  z.object({ action: z.literal('break_correction_escalate'), requestId: z.string().uuid(), reasonCode: z.enum(['receptionist_unavailable','evidence_requires_manager','staff_dispute','exceptional_case']) }),
  z.object({ action: z.literal('break_extension_request'), breakId: z.string().uuid(), minutes: z.union([z.literal(20),z.literal(40)]), reason: z.string().trim().min(8).max(500) }),
  z.object({ action: z.literal('break_emergency_exception'), breakId: z.string().uuid(), reason: z.string().trim().min(8).max(500), emergencyImpossibilityReason: z.string().trim().min(30).max(1000) }),
  z.object({ action: z.literal('break_extension_review'), requestId: z.string().uuid(), decision: z.enum(['approved','rejected']), note: z.string().trim().max(500).default('') }),
  z.object({ action: z.literal('early_start_request'), branchId: z.string().uuid().optional(), reason: z.string().trim().min(8).max(500) }),
  z.object({ action: z.literal('early_start_review'), requestId: z.string().uuid(), decision: z.enum(['approved','rejected']), note: z.string().trim().min(8).max(500) }),
  z.object({ action: z.literal('overtime_request'), minutes: z.number().int().min(1).max(720), reason: z.string().trim().min(8).max(500), timeEntryId: z.string().uuid().optional(), branchId: z.string().uuid().optional() }),
  z.object({ action: z.literal('overtime_end'), requestId: z.string().uuid() }),
  z.object({ action: z.literal('overtime_review'), requestId: z.string().uuid(), decision: z.enum(['approved','rejected','needs_admin_approval']), note: z.string().trim().max(500).default('') }),
  z.object({ action: z.literal('attendance_correction'), entryId: z.string().uuid(), clockInAt: z.string().datetime({ offset: true }), clockOutAt: z.string().datetime({ offset: true }), reason: z.string().trim().min(8).max(500) }),
  z.object({ action: z.literal('attendance_correction_request'), entryId: z.string().uuid(), clockInAt: z.string().datetime({ offset: true }), clockOutAt: z.string().datetime({ offset: true }), reason: z.string().trim().min(8).max(500) }),
  z.object({ action: z.literal('attendance_correction_review'), requestId: z.string().uuid(), decision: z.enum(['approved','rejected']), note: z.string().trim().max(500).default('') }),
  z.object({ action: z.literal('missed_clock_in_request'), clockInAt: z.string().datetime({ offset: true }), clockOutAt: z.string().datetime({ offset: true }).nullable().optional(), reason: z.string().trim().min(8).max(500) }),
  z.object({ action: z.literal('missed_clock_in_review'), requestId: z.string().uuid(), decision: z.enum(['approved','rejected']), note: z.string().trim().max(500).default('') }),
  z.object({ action: z.literal('time_off_request'), startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), reason: z.string().trim().min(8).max(500) }),
  z.object({ action: z.literal('time_off_review'), requestId: z.string().uuid(), decision: z.enum(['approved','rejected']), note: z.string().trim().max(500).default('') }),
  z.object({ action: z.literal('tip_reconcile'), tipId: z.string().uuid(), idempotencyKey: z.string().trim().min(8).max(100) }),
  z.object({ action: z.literal('tip_payout'), tipId: z.string().uuid(), payoutMethod: z.enum(['cash','bank','other']), payoutReference: z.string().trim().min(3).max(120), idempotencyKey: z.string().trim().min(8).max(100) }),
  z.object({ action: z.literal('commission_approve'), commissionId: z.string().uuid() }),
  z.object({ action: z.literal('commission_paid'), commissionId: z.string().uuid(), payoutMethod:z.enum(['cash','bank','other']), payoutReference:z.string().trim().min(3).max(120), idempotencyKey:z.string().min(8).max(100) })
]);

export async function POST(req: Request) {
  const g = await authed();
  if ('res' in g) return g.res;
  const body = actionSchema.safeParse(await req.json().catch(() => null));
  if (!body.success) return fail(400, 'invalid', 'Invalid workforce action.');
  const db = admin();
  if (body.data.action === 'clock_in' || body.data.action === 'clock_out' || body.data.action === 'break_start' || body.data.action === 'break_end') {
    if (!['staff','receptionist','manager','admin'].includes(g.s.role)) return fail(403, 'forbidden', 'Your role cannot record workforce attendance.');
    const branchId = body.data.branchId ?? g.s.branchId;
    if (!g.s.branchIds.includes(branchId)) return fail(403, 'branch_forbidden', 'You are not assigned to this branch.');
    if (body.data.action === 'clock_in' && ['manager','receptionist'].includes(g.s.role)) {
      const localDate = new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Nairobi',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
      const weekday = new Date(`${localDate}T12:00:00+03:00`).getDay();
      const localTime = new Date().toLocaleTimeString('en-GB',{timeZone:'Africa/Nairobi',hour:'2-digit',minute:'2-digit',hour12:false});
      const { data: scheduled, error: scheduleError } = await db.from('workforce_schedules')
        .select('id,branch_id,start_time,end_time').eq('salon_id',g.s.salonId).eq('user_id',g.s.userId)
        .eq('weekday',weekday).lte('start_time',localTime).gt('end_time',localTime).limit(2);
      if (scheduleError) return dbFail(scheduleError);
      if (!scheduled?.length || scheduled.length !== 1 || scheduled[0].branch_id !== branchId) {
        return fail(403,'scheduled_branch_required','Clock in only at the branch and time assigned on your active schedule.');
      }
    }
    const { data, error } = await db.rpc('record_workforce_time_for_salon', {
      p_actor: g.s.userId, p_salon: g.s.salonId, p_staff: g.s.userId,
      p_branch: branchId, p_action: body.data.action, p_reason: null,
      p_break_minutes: body.data.action === 'break_start' ? body.data.breakMinutes : null
    });
    if (error) {
      const message = String(error.message ?? '');
      if (message.includes('shift_already_open')) return fail(409, 'shift_already_open', 'You already have an open shift. Refresh the workforce page.');
      if (message.includes('scheduled_shift_already_recorded')) return fail(409, 'scheduled_shift_already_recorded', 'A clock-in is already recorded for this scheduled shift today. Contact reception if a correction is needed.');
      if (message.includes('no_open_shift')) return fail(409, 'no_open_shift', 'There is no open shift to clock out from.');
      if (message.includes('break_still_open')) return fail(409, 'break_still_open', 'End your break before clocking out.');
      if (message.includes('break_allowance_exhausted')) return fail(409, 'break_allowance_exhausted', 'This shift has used its two permitted breaks or its 40-minute total planned break allowance.');
      if (message.includes('invalid_break_duration')) return fail(400, 'invalid_break_duration', 'Choose either a 20-minute or 40-minute break.');
      if (message.includes('early_start_authorization_required')) return fail(409, 'early_start_authorization_required', 'Request and receive receptionist approval before clocking in ahead of your scheduled shift.');
      if (message.includes('no_open_break')) return fail(409, 'no_open_break', 'There is no active break to end.');
      if (message.includes('staff_branch_mismatch')) return fail(403, 'staff_branch_mismatch', 'Your active workforce assignment does not match this branch.');
      if (message.includes('forbidden')) return fail(403, 'forbidden', 'Your active salon role or branch assignment does not permit this action.');
      if (message.includes('break_already_open')) return fail(409, 'break_already_open', 'A break is already in progress.');
      return dbFail(error);
    }
    return ok({ id: data, action: body.data.action });
  }
  if (body.data.action === 'break_extension_request' || body.data.action === 'break_emergency_exception') {
    if (g.s.role !== 'staff') return fail(403,'forbidden','Only the stylist can request additional break time or an emergency exception.');
    const {data,error}=await db.rpc('request_staff_break_extension_for_salon',{
      p_actor:g.s.userId,p_salon:g.s.salonId,p_break:body.data.breakId,
      p_minutes:body.data.action === 'break_extension_request' ? body.data.minutes : 0,p_reason:body.data.reason,
      p_emergency_impossibility_reason:body.data.action === 'break_emergency_exception' ? body.data.emergencyImpossibilityReason : null
    });
    if(error){const m=String(error.message??'');
      if(m.includes('break_not_found'))return fail(404,'break_not_found','Break record not found.');
      if(m.includes('break_not_active'))return fail(409,'break_not_active','Only an active break can be extended.');
      if(m.includes('emergency_exception_after_break_only'))return fail(409,'emergency_exception_after_break_only','An emergency exception can only be submitted after the break has ended.');
      if(m.includes('emergency_reason_required'))return fail(400,'emergency_reason_required','Explain why prior manager approval was genuinely impossible (at least 30 characters).');
      if(m.includes('invalid_extension_minutes'))return fail(400,'invalid_extension_minutes','Choose a 20- or 40-minute extension.');
      if(m.includes('request_pending')||m.includes('duplicate key'))return fail(409,'request_pending','A break request is already awaiting review.');
      if(m.includes('staff_branch_mismatch')||m.includes('forbidden'))return fail(403,'forbidden','You are not authorised for this break.');
      return dbFail(error);
    }
    return ok({id:data,status:'pending'},201);
  }
  if (body.data.action === 'break_extension_review') {
    if (!['receptionist','manager'].includes(g.s.role)) return fail(403,'forbidden','Only assigned reception or management can review break extensions.');
    if (body.data.decision==='rejected' && body.data.note.trim().length<8) return fail(400,'review_note_required','Provide a rejection reason of at least eight characters.');
    const {data,error}=await db.rpc('review_staff_break_extension_for_salon',{
      p_actor:g.s.userId,p_salon:g.s.salonId,p_request:body.data.requestId,
      p_decision:body.data.decision,p_note:body.data.note
    });
    if(error){const m=String(error.message??'');
      if(m.includes('request_not_found'))return fail(404,'request_not_found','Break request not found.');
      if(m.includes('invalid_transition'))return fail(409,'invalid_transition','This request has already been reviewed.');
      if(m.includes('wrong_reviewer_role'))return fail(403,'wrong_reviewer_role','This request must be reviewed by the role selected by the break policy.');
      if(m.includes('break_not_active'))return fail(409,'break_not_active','The break ended before the extension was approved.');
      if(m.includes('review_note_required'))return fail(400,'review_note_required','Provide a rejection reason.');
      if(m.includes('forbidden'))return fail(403,'forbidden','You are not authorised to review this branch request.');
      return dbFail(error);
    }
    return ok({id:body.data.requestId,status:data});
  }
  if (body.data.action === 'break_return_request') {
    if (!['receptionist','manager'].includes(g.s.role)) return fail(403,'forbidden','Only an assigned receptionist or manager can request an early return from break.');
    const branchId = body.data.branchId ?? g.s.branchId;
    if (!g.s.branchIds.includes(branchId)) return fail(403,'branch_forbidden','You are not assigned to this branch.');
    if (body.data.requestType === 'urgent' && g.s.role !== 'manager') return fail(403,'urgent_manager_only','Only a branch manager can send an urgent return request.');
    const {data,error}=await db.rpc('request_staff_break_return_choice_for_salon',{
      p_actor:g.s.userId,p_salon:g.s.salonId,p_break:body.data.breakId,
      p_request_type:body.data.requestType,p_reason_code:body.data.reasonCode
    });
    if(error){const m=String(error.message??'');
      if(m.includes('break_not_active'))return fail(409,'break_not_active','The stylist is no longer on this break.');
      if(m.includes('urgent_manager_only'))return fail(403,'urgent_manager_only','Only a manager can send this urgent request.');
      if(m.includes('invalid_request'))return fail(400,'invalid_request','Choose a valid return-request reason.');
      if(m.includes('duplicate key'))return fail(409,'request_pending','A return request is already pending for this break.');
      if(m.includes('forbidden'))return fail(403,'forbidden','You are not authorised for this branch.');
      return dbFail(error);
    }
    return ok({id:data,status:'pending'},201);
  }
  if (body.data.action === 'break_return_response') {
    if(g.s.role!=='staff')return fail(403,'forbidden','Only the stylist can respond to a return request.');
    const {data,error}=await db.rpc('respond_staff_break_return_for_salon',{
      p_actor:g.s.userId,p_salon:g.s.salonId,p_request:body.data.requestId,p_decision:body.data.decision
    });
    if(error){const m=String(error.message??'');
      if(m.includes('not_found'))return fail(404,'not_found','Return request not found.');
      if(m.includes('invalid_transition'))return fail(409,'invalid_transition','This return request has already been answered or expired.');
      if(m.includes('break_not_active'))return fail(409,'break_not_active','The break has already ended; the request has expired.');
      return dbFail(error);
    }
    return ok({id:body.data.requestId,status:data});
  }
  if (body.data.action === 'break_ready') {
    if(g.s.role!=='staff')return fail(403,'forbidden','Only the stylist can confirm readiness for bookings.');
    const {data,error}=await db.rpc('confirm_staff_ready_for_bookings_for_salon',{
      p_actor:g.s.userId,p_salon:g.s.salonId,p_time_entry:body.data.timeEntryId
    });
    if(error){const m=String(error.message??'');
      if(m.includes('open_shift_not_found'))return fail(404,'open_shift_not_found','The active shift could not be found.');
      if(m.includes('break_still_active'))return fail(409,'break_still_active','End the active break before confirming readiness.');
      if(m.includes('break_not_completed'))return fail(409,'break_not_completed','There is no completed break awaiting a readiness confirmation.');
      return dbFail(error);
    }
    return ok({timeEntryId:body.data.timeEntryId,readyForBookingsAt:data});
  }
  if (body.data.action === 'break_correction_request') {
    if(g.s.role!=='staff')return fail(403,'forbidden','Only the stylist can request correction of their own break.');
    const {data,error}=await db.rpc('submit_staff_break_correction_for_salon',{
      p_actor:g.s.userId,p_salon:g.s.salonId,p_break:body.data.breakId,
      p_proposed_ended_at:body.data.proposedEndedAt,p_reason:body.data.reason
    });
    if(error){const m=String(error.message??'');
      if(m.includes('not_found'))return fail(404,'not_found','Break record not found.');
      if(m.includes('invalid_time_overlap'))return fail(409,'invalid_time_overlap','The corrected break interval overlaps another recorded break.');
      if(m.includes('invalid_time'))return fail(400,'invalid_time','The corrected break end must be after its start, not in the future, and within the shift.');
      if(m.includes('no_change'))return fail(400,'no_change','The proposed time is already recorded.');
      if(m.includes('invalid_reason'))return fail(400,'invalid_reason','Provide a reason of at least eight characters.');
      if(m.includes('duplicate key'))return fail(409,'request_pending','A correction request is already awaiting review for this break.');
      return dbFail(error);
    }
    return ok({id:data,status:'pending'},201);
  }
  if (body.data.action === 'break_correction_escalate') {
    if (g.s.role !== 'receptionist') return fail(403,'forbidden','Only the assigned branch receptionist can escalate a break correction.');
    const {data,error}=await db.rpc('escalate_staff_break_correction_for_salon',{
      p_actor:g.s.userId,p_salon:g.s.salonId,p_request:body.data.requestId,
      p_reason_code:body.data.reasonCode
    });
    if(error){const m=String(error.message??'');
      if(m.includes('not_found'))return fail(404,'not_found','Break correction request not found.');
      if(m.includes('invalid_transition'))return fail(409,'invalid_transition','This correction has already been reviewed.');
      if(m.includes('already_escalated'))return fail(409,'already_escalated','This correction has already been escalated.');
      if(m.includes('self_review_forbidden'))return fail(403,'self_review_forbidden','You cannot escalate your own break correction.');
      if(m.includes('invalid_escalation_reason'))return fail(400,'invalid_escalation_reason','Choose a valid escalation reason.');
      if(m.includes('manager_unavailable'))return fail(409,'manager_unavailable','No active manager is assigned to this branch. Ask an administrator to assign a manager before escalating.');
      if(m.includes('forbidden'))return fail(403,'forbidden','You are not authorised for this branch.');
      return dbFail(error);
    }
    return ok({id:body.data.requestId,status:data});
  }
  if (body.data.action === 'break_correction_review') {
    if(!['receptionist','manager'].includes(g.s.role))return fail(403,'forbidden','Only an assigned receptionist or an escalated branch manager can review break corrections.');
    if(body.data.decision==='rejected'&&body.data.note.trim().length<8)return fail(400,'review_note_required','Provide a rejection reason of at least eight characters.');
    const {data,error}=await db.rpc('review_staff_break_correction_for_salon',{
      p_actor:g.s.userId,p_salon:g.s.salonId,p_request:body.data.requestId,
      p_decision:body.data.decision,p_note:body.data.note
    });
    if(error){const m=String(error.message??'');
      if(m.includes('not_found'))return fail(404,'not_found','Break correction request not found.');
      if(m.includes('invalid_transition'))return fail(409,'invalid_transition','This correction has already been reviewed.');
      if(m.includes('self_review_forbidden'))return fail(403,'self_review_forbidden','You cannot review your own break correction.');
      if(m.includes('review_note_required'))return fail(400,'review_note_required','Provide a rejection reason of at least eight characters.');
      if(m.includes('invalid_time_overlap'))return fail(409,'invalid_time_overlap','The proposed break interval now overlaps another recorded break.');
      if(m.includes('invalid_time'))return fail(409,'invalid_time','The proposed time no longer passes shift validation.');
      if(m.includes('manager_escalation_required'))return fail(403,'manager_escalation_required','A manager can review only after the receptionist has escalated this request.');
      if(m.includes('receptionist_review_required'))return fail(403,'receptionist_review_required','The receptionist must review this request first or formally escalate it.');
      if(m.includes('forbidden'))return fail(403,'forbidden','You are not authorised to review corrections for this branch.');
      return dbFail(error);
    }
    return ok({id:body.data.requestId,status:data});
  }
  if (body.data.action === 'early_start_request') {
    if (g.s.role !== 'staff') return fail(403, 'forbidden', 'Only the stylist can request an early start.');
    const branchId = body.data.branchId ?? g.s.branchId;
    if (!g.s.branchIds.includes(branchId)) return fail(403, 'branch_forbidden', 'You are not assigned to this branch.');
    const { data, error } = await db.rpc('submit_staff_early_start_for_salon', {
      p_actor: g.s.userId, p_salon: g.s.salonId, p_branch: branchId, p_reason: body.data.reason
    });
    if (error) {
      const m = String(error.message ?? '');
      if (m.includes('scheduled_hours_missing')) return fail(409, 'scheduled_hours_missing', 'Your scheduled start could not be verified. Contact reception.');
      if (m.includes('early_start_window_closed')) return fail(409, 'early_start_window_closed', 'Your scheduled shift has already started. Use normal clock-in.');
      if (m.includes('shift_already_open')) return fail(409, 'shift_already_open', 'You already have an open shift.');
      if (m.includes('staff_branch_mismatch')) return fail(403, 'staff_branch_mismatch', 'Your active staff assignment does not match this branch.');
      if (m.includes('invalid_reason')) return fail(400, 'invalid_reason', 'Provide a reason of at least eight characters.');
      if (m.includes('duplicate key')) return fail(409, 'early_start_request_exists', 'An early-start request already exists for this scheduled shift.');
      return dbFail(error);
    }
    return ok({ id: data, status: 'pending' }, 201);
  }
  if (body.data.action === 'early_start_review') {
    if (g.s.role !== 'manager') return fail(403, 'forbidden', 'Only an assigned branch manager can review early-start requests.');
    const { data, error } = await db.rpc('review_staff_early_start_for_salon', {
      p_actor: g.s.userId, p_salon: g.s.salonId, p_request: body.data.requestId,
      p_decision: body.data.decision, p_note: body.data.note
    });
    if (error) {
      const m = String(error.message ?? '');
      if (m.includes('not_found')) return fail(404, 'not_found', 'Early-start request not found.');
      if (m.includes('invalid_transition')) return fail(409, 'invalid_transition', 'This early-start request has already been reviewed.');
      if (m.includes('early_start_window_closed')) return fail(409, 'early_start_window_closed', 'The scheduled start has passed. This request can no longer be approved.');
      if (m.includes('review_note_required')) return fail(400, 'review_note_required', 'Provide an approval or rejection reason of at least eight characters.');
      if (m.includes('self_review_forbidden')) return fail(403, 'self_review_forbidden', 'You cannot approve your own early-start request.');
      if (m.includes('shift_already_open')) return fail(409, 'shift_already_open', 'The stylist already has an open shift; resolve it before approving.');
      if (m.includes('manager_unavailable')) return fail(409, 'manager_unavailable', 'No active manager is assigned to this branch. Ask an administrator to assign a manager before requesting an early start.');
      if (m.includes('staff_branch_mismatch')) return fail(403, 'staff_branch_mismatch', 'The stylist no longer has an active assignment to this branch.');
      if (m.includes('forbidden')) return fail(403, 'forbidden', 'You are not authorised to review requests for this branch.');
      return dbFail(error);
    }
    return ok({ id: body.data.requestId, status: data });
  }
  if (body.data.action === 'overtime_request') {
    if (!['staff','receptionist','manager'].includes(g.s.role)) return fail(403, 'forbidden', 'Only an assigned workforce member can request overtime.');
    if (!body.data.timeEntryId) return fail(400, 'scheduled_shift_required', 'A completed scheduled shift is required before requesting overtime.');
    const { data: overtimeEntry, error: overtimeEntryError } = await db.from('staff_time_entries')
      .select('id,branch_id').eq('id', body.data.timeEntryId).eq('salon_id', g.s.salonId)
      .eq('staff_id', g.s.userId).maybeSingle();
    if (overtimeEntryError) return dbFail(overtimeEntryError);
    if (!overtimeEntry) return fail(404, 'scheduled_shift_required', 'The scheduled shift could not be found.');
    const overtimeBranchId = overtimeEntry.branch_id;
    if ((body.data.branchId && body.data.branchId !== overtimeBranchId) || !g.s.branchIds.includes(overtimeBranchId)) return fail(403, 'branch_forbidden', 'Overtime must use the branch recorded on your scheduled shift.');
    const { data, error } = await db.rpc('submit_staff_overtime_for_salon', {
      p_actor: g.s.userId, p_salon: g.s.salonId, p_branch: overtimeBranchId,
      p_minutes: body.data.minutes, p_reason: body.data.reason, p_time_entry: body.data.timeEntryId ?? null
    });
    if (error) {
      const message = String(error.message ?? '');
      if (message.includes('scheduled_shift_not_ended')) return fail(409, 'scheduled_shift_not_ended', 'Overtime can only be requested after your scheduled shift has ended.');
      if (message.includes('scheduled_hours_missing')) return fail(409, 'scheduled_hours_missing', 'Your branch schedule could not be verified. Contact reception before requesting overtime.');
      if (message.includes('shift_not_closed_at_schedule')) return fail(409, 'shift_not_closed_at_schedule', 'This shift was clocked out before its scheduled finish and cannot be used for overtime.');
      if (message.includes('scheduled_shift_required') || message.includes('invalid_time_entry')) return fail(409, 'scheduled_shift_required', 'A completed scheduled shift is required before requesting overtime.');
      if (message.includes('overtime_request_exists')) return fail(409, 'overtime_request_exists', 'An active overtime request already exists for this shift.');
      if (message.includes('invalid_request')) return fail(400, 'invalid_overtime_request', 'Enter a valid overtime duration and reason.');
      return dbFail(error);
    }
    return ok({ id: data, status: 'pending' });
  }
  if (body.data.action === 'overtime_end') {
    if (!['staff','receptionist','manager'].includes(g.s.role)) return fail(403, 'forbidden', 'Only the workforce member can end their own overtime session.');
    const { data: actualMinutes, error } = await db.rpc('finish_staff_overtime_for_salon', {
      p_actor: g.s.userId, p_salon: g.s.salonId, p_request: body.data.requestId
    });
    if (error) {
      const message = String(error.message ?? '');
      if (message.includes('not_found')) return fail(404, 'not_found', 'Overtime request not found.');
      if (message.includes('overtime_not_approved')) return fail(409, 'overtime_not_approved', 'Wait until reception approves the overtime request before ending overtime.');
      if (message.includes('overtime_already_ended')) return fail(409, 'overtime_already_ended', 'This overtime session has already ended.');
      if (message.includes('forbidden')) return fail(403, 'forbidden', 'You can only end your own overtime session.');
      return dbFail(error);
    }
    const { data: updated, error: updatedError } = await db.from('staff_overtime_requests')
      .select('status,actual_minutes').eq('id', body.data.requestId).eq('salon_id', g.s.salonId).maybeSingle();
    if (updatedError) return dbFail(updatedError);
    return ok({ id: body.data.requestId, actualMinutes: actualMinutes ?? updated?.actual_minutes ?? 0, status: updated?.status ?? 'approved' });
  }
  if (body.data.action === 'tip_reconcile') {
    if (!['manager','admin'].includes(g.s.role)) return fail(403,'forbidden','Only management can reconcile tips.');
    const {data,error}=await db.rpc('reconcile_customer_tip_for_salon',{
      p_actor:g.s.userId,p_salon:g.s.salonId,p_tip:body.data.tipId,p_idempotency_key:body.data.idempotencyKey
    });
    if(error){
      const m=String(error.message??'');
      if(m.includes('tip_reconciliation_idempotency_conflict'))return fail(409,'idempotency_key_conflict','This reconciliation key was already used for a different tip or actor.');
      if(m.includes('invalid_tip_transition'))return fail(409,'invalid_transition','Only a pending tip can be reconciled.');
      if(m.includes('not_found'))return fail(404,'not_found','Tip record not found.');
      if(m.includes('forbidden'))return fail(403,'branch_forbidden','You are not authorised to reconcile this tip.');
      if(m.includes('invalid_idempotency_key'))return fail(400,'invalid','Provide a valid idempotency key.');
      return dbFail(error);
    }
    return ok({id:data,status:'reconciled'});
  }
  if (body.data.action === 'tip_payout') {
    if (g.s.role !== 'admin') return fail(403,'forbidden','Only an admin can record tip settlement.');
    const {data,error}=await db.rpc('pay_out_customer_tip_for_salon',{
      p_actor:g.s.userId,p_salon:g.s.salonId,p_tip:body.data.tipId,
      p_method:body.data.payoutMethod,p_reference:body.data.payoutReference,
      p_idempotency_key:body.data.idempotencyKey
    });
    if(error){
      const m=String(error.message??'');
      if(m.includes('tip_payout_idempotency_conflict'))return fail(409,'idempotency_key_conflict','This payout key was already used with different settlement details.');
      if(m.includes('invalid_tip_transition'))return fail(409,'invalid_transition','The tip must be reconciled before payout.');
      if(m.includes('cash_drawer_not_open'))return fail(409,'cash_drawer_not_open','Open the branch cash drawer before recording a cash tip payout, or choose bank/other.');
      if(m.includes('invalid_tip_payout_details'))return fail(400,'invalid_payout','Provide a supported settlement method, reference and idempotency key.');
      if(m.includes('not_found'))return fail(404,'not_found','Tip record not found.');
      if(m.includes('forbidden'))return fail(403,'forbidden','Only an active salon administrator can record tip settlement.');
      return dbFail(error);
    }
    return ok({id:data,status:'paid_out'});
  }
  if (body.data.action === 'commission_paid') {
    if (g.s.role !== 'admin') return fail(403,'forbidden','Only an admin can record commission payout.');
    const {data,error}=await db.rpc('record_staff_commission_payout_for_salon',{
      p_actor:g.s.userId,p_salon:g.s.salonId,p_ledger:body.data.commissionId,p_adjustment:null,
      p_method:body.data.payoutMethod,p_reference:body.data.payoutReference,p_idempotency_key:body.data.idempotencyKey
    });
    if(error){
      const m=error.message??'';
      if(m.includes('not_found'))return fail(404,'not_found','Commission record not found.');
      if(m.includes('payout_idempotency_conflict'))return fail(409,'idempotency_key_conflict','This payout key was already used with different payout details.');
      if(m.includes('payout_already_recorded'))return fail(409,'payout_already_recorded','This commission already has a recorded payout.');
      if(m.includes('invalid_payout_transition'))return fail(409,'invalid_transition','Commission must be approved before payout.');
      if(m.includes('invalid_payout_details'))return fail(400,'invalid_payout','Provide a valid payout method and reference.');
      if(m.includes('cash_drawer_not_open'))return fail(409,'cash_drawer_not_open','Open the branch cash drawer before recording a cash payout, or choose bank/other.');
      return fail(500,'payout_failed','Could not record the commission payout.');
    }
    return ok({id:body.data.commissionId,payoutId:data,status:'paid'});
  }
  if (body.data.action === 'commission_approve') {
    if (!['manager','admin'].includes(g.s.role)) return fail(403,'forbidden','Only management can approve commission records.');
    const {data,error}=await db.rpc('approve_staff_commission_for_salon',{
      p_actor:g.s.userId,p_salon:g.s.salonId,p_ledger:body.data.commissionId
    });
    if(error){
      const m=String(error.message??'');
      if(m.includes('not_found'))return fail(404,'not_found','Commission record not found.');
      if(m.includes('self_approval_forbidden'))return fail(403,'self_approval_forbidden','You cannot approve your own commission.');
      if(m.includes('invalid_commission_transition'))return fail(409,'invalid_transition','Commission is not awaiting approval.');
      if(m.includes('forbidden'))return fail(403,'branch_forbidden','You are not authorised to approve this commission.');
      if(m.includes('invalid_commission_approval'))return fail(400,'invalid','Invalid commission approval request.');
      return dbFail(error);
    }
    return ok({id:data,status:'approved'});
  }
  if (body.data.action === 'time_off_request') {
    if (g.s.role !== 'staff') return fail(403,'forbidden','Only staff can submit their own time-off request.');
    const {data,error}=await db.rpc('request_staff_time_off_for_salon',{
      p_actor:g.s.userId,p_salon:g.s.salonId,p_branch:g.s.branchId,
      p_start_date:body.data.startDate,p_end_date:body.data.endDate,p_reason:body.data.reason
    });
    if(error){
      const message=String(error.message??'');
      if(message.includes('invalid_time_off_dates'))return fail(400,'invalid_dates','Choose a future date range of no more than 90 days.');
      if(message.includes('invalid_time_off_reason'))return fail(400,'invalid_reason','Provide a reason of at least eight characters.');
      if(message.includes('time_off_overlap'))return fail(409,'time_off_overlap','You already have a pending or approved request during this period.');
      if(message.includes('staff_branch_mismatch'))return fail(403,'branch_mismatch','Your active staff profile does not match this branch.');
      return dbFail(error);
    }
    return ok({id:data,status:'pending'},201);
  }
  if (body.data.action === 'time_off_review') {
    if (!['manager','admin'].includes(g.s.role)) return fail(403,'forbidden','Only management can review time-off requests.');
    const {data,error}=await db.rpc('review_staff_time_off_for_salon',{
      p_actor:g.s.userId,p_salon:g.s.salonId,p_request:body.data.requestId,
      p_decision:body.data.decision,p_note:body.data.note
    });
    if(error){
      const message=String(error.message??'');
      if(message.includes('not_found'))return fail(404,'not_found','Time-off request not found.');
      if(message.includes('invalid_transition'))return fail(409,'invalid_transition','This request has already been reviewed.');
      if(message.includes('appointments_conflict'))return fail(409,'appointments_conflict','The stylist has existing appointments during these dates. Reschedule or reassign them before approving leave.');
      if(message.includes('time_off_overlap'))return fail(409,'time_off_overlap','This request overlaps another approved time-off period.');
      if(message.includes('self_review_forbidden'))return fail(403,'self_review_forbidden','You cannot approve your own overtime request.');
    if(message.includes('admin_approval_required'))return fail(403,'admin_approval_required','Manager overtime must be approved by an admin.');
    if(message.includes('manager_approval_required'))return fail(403,'manager_approval_required','Receptionist overtime must be approved by a manager or admin.');
    if(message.includes('forbidden'))return fail(403,'forbidden','You are not authorised to review this branch request.');
      return dbFail(error);
    }
    return ok({id:data,status:body.data.decision});
  }
  if (body.data.action === 'missed_clock_in_request') {
    if(g.s.role!=='staff')return fail(403,'forbidden','Only staff can report their own missed clock-in.');
    const {data,error}=await db.rpc('submit_staff_missed_clock_in_for_salon',{
      p_actor:g.s.userId,p_salon:g.s.salonId,p_branch:g.s.branchId,p_clock_in_at:body.data.clockInAt,
      p_clock_out_at:body.data.clockOutAt??null,p_reason:body.data.reason
    });
    if(error){const m=String(error.message??'');
      if(m.includes('staff_branch_mismatch'))return fail(403,'branch_mismatch','Your active staff branch could not be verified.');
      if(m.includes('attendance_overlap'))return fail(409,'attendance_overlap','These times overlap an existing attendance record.');
      if(m.includes('invalid_time_range'))return fail(400,'invalid_time_range','Use a time within the last seven days, not in the future, and a valid shift duration.');
      if(m.includes('invalid_reason'))return fail(400,'invalid_reason','Provide a reason of at least eight characters.');
      if(m.includes('duplicate key'))return fail(409,'pending_request_exists','You already have a missed clock-in request awaiting review.');
      if(m.includes('forbidden'))return fail(403,'forbidden','Only active staff can submit this request.');
      return dbFail(error);
    }
    return ok({id:data,status:'pending'},201);
  }
  if (body.data.action === 'missed_clock_in_review') {
    if(!['manager','admin'].includes(g.s.role))return fail(403,'forbidden','Only management can review missed clock-in requests.');
    if(body.data.decision==='rejected'&&body.data.note.trim().length<8)return fail(400,'review_note_required','Provide a rejection reason of at least eight characters.');
    const {data,error}=await db.rpc('review_staff_missed_clock_in_for_salon',{
      p_actor:g.s.userId,p_salon:g.s.salonId,p_request:body.data.requestId,p_decision:body.data.decision,p_note:body.data.note
    });
    if(error){const m=String(error.message??'');
      if(m.includes('not_found'))return fail(404,'not_found','Request not found.');
      if(m.includes('invalid_transition'))return fail(409,'invalid_transition','This request has already been reviewed.');
      if(m.includes('self_review_forbidden'))return fail(403,'self_review_forbidden','You cannot approve your own missed clock-in.');
      if(m.includes('review_note_required'))return fail(400,'review_note_required','Provide a rejection reason.');
      if(m.includes('attendance_overlap'))return fail(409,'attendance_overlap','The claimed time overlaps another attendance entry; resolve the conflict first.');
      if(m.includes('forbidden'))return fail(403,'forbidden','You are not authorised to review this branch.');
      return dbFail(error);
    }
    return ok(data);
  }
  if (body.data.action === 'attendance_correction_request') {
    if (g.s.role !== 'staff') return fail(403, 'forbidden', 'Only staff can request corrections to their own attendance.');
    const {data,error}=await db.rpc('submit_staff_attendance_correction_for_salon',{
      p_actor:g.s.userId,p_salon:g.s.salonId,p_entry:body.data.entryId,
      p_clock_in_at:body.data.clockInAt,p_clock_out_at:body.data.clockOutAt,p_reason:body.data.reason
    });
    if(error){
      const m=String(error.message??'');
      if(m.includes('not_found'))return fail(404,'not_found','Attendance record not found.');
      if(m.includes('request_pending'))return fail(409,'request_pending','A correction request is already awaiting review for this shift.');
      if(m.includes('no_change_requested'))return fail(400,'no_change_requested','Change at least one punch time before submitting.');
      if(m.includes('break_still_open'))return fail(409,'break_still_open','End the active break before requesting a correction.');
      if(m.includes('invalid_time_range'))return fail(400,'invalid_time_range','Clock-out must be after clock-in and the shift cannot exceed 24 hours.');
      if(m.includes('invalid_correction_reason'))return fail(400,'invalid_reason','Provide a reason of at least eight characters.');
      if(m.includes('forbidden'))return fail(403,'forbidden','You can request corrections only for your own active-branch attendance.');
      return dbFail(error);
    }
    return ok({id:data,status:'pending'},201);
  }
  if (body.data.action === 'attendance_correction_review') {
    if (!['manager','admin'].includes(g.s.role)) return fail(403,'forbidden','Only management can review attendance correction requests.');
    if(body.data.decision==='rejected'&&body.data.note.trim().length<8)return fail(400,'review_note_required','Provide a rejection reason of at least eight characters.');
    const {data,error}=await db.rpc('review_staff_attendance_correction_for_salon',{
      p_actor:g.s.userId,p_salon:g.s.salonId,p_request:body.data.requestId,
      p_decision:body.data.decision,p_note:body.data.note
    });
    if(error){
      const m=String(error.message??'');
      if(m.includes('not_found'))return fail(404,'not_found','Correction request not found.');
      if(m.includes('invalid_transition'))return fail(409,'invalid_transition','This request has already been reviewed.');
      if(m.includes('self_review_forbidden'))return fail(403,'self_review_forbidden','You cannot review your own attendance correction.');
      if(m.includes('review_note_required'))return fail(400,'review_note_required','Provide a rejection reason of at least eight characters.');
      if(m.includes('forbidden'))return fail(403,'forbidden','You are not authorised to review requests for this branch.');
      if(m.includes('break_still_open')||m.includes('another_open_shift'))return fail(409,'attendance_conflict','Resolve the active break or conflicting open shift before approving.');
      return dbFail(error);
    }
    return ok(data);
  }
  if (body.data.action === 'attendance_correction') {
    if (!['manager','admin'].includes(g.s.role)) return fail(403,'forbidden','Only management can correct attendance records.');
    const { data, error } = await db.rpc('correct_staff_time_entry_for_salon', {
      p_actor:g.s.userId,p_salon:g.s.salonId,p_entry:body.data.entryId,
      p_clock_in_at:body.data.clockInAt,p_clock_out_at:body.data.clockOutAt,p_reason:body.data.reason
    });
    if(error){
      const message=String(error.message??'');
      if(message.includes('not_found'))return fail(404,'not_found','Attendance record not found.');
      if(message.includes('invalid_correction_reason'))return fail(400,'invalid_correction_reason','Provide a reason of at least eight characters.');
      if(message.includes('invalid_time_range'))return fail(400,'invalid_time_range','Clock-out must be after clock-in and the shift cannot exceed 24 hours.');
      if(message.includes('break_still_open'))return fail(409,'break_still_open','Close the active break before correcting this shift.');
      if(message.includes('another_open_shift'))return fail(409,'another_open_shift','This staff member has another open shift. Resolve it before correcting this record.');
      if(message.includes('forbidden'))return fail(403,'forbidden','You are not authorised to correct attendance for this branch.');
      return dbFail(error);
    }
    return ok({id:data,status:'corrected'});
  }
  if (body.data.action !== 'overtime_review') return fail(400,'invalid_action','Unsupported workforce action.');
  if (!['receptionist','manager','admin'].includes(g.s.role)) return fail(403, 'forbidden', 'Only the assigned reviewer or an administrator can approve overtime.');
  if (body.data.decision === 'rejected' && body.data.note.trim().length < 8) return fail(400,'review_note_required','Provide a rejection reason of at least eight characters.');
  const { data: finalStatus, error } = await db.rpc('review_staff_overtime_with_status_for_salon', {
    p_actor: g.s.userId, p_salon: g.s.salonId, p_request: body.data.requestId,
    p_decision: body.data.decision, p_note: body.data.note
  });
  if (error) {
    const message=String(error.message??'');
    if(message.includes('review_staff_overtime_with_status_for_salon'))return fail(503,'overtime_review_unavailable','The overtime review update is pending. Please contact an administrator before retrying.');
    if(message.includes('not_found'))return fail(404,'not_found','Overtime request not found.');
    if(message.includes('invalid_decision'))return fail(409,'invalid_decision','This overtime request has already been reviewed or the decision is invalid.');
    if(message.includes('self_review_forbidden'))return fail(403,'self_review_forbidden','You cannot approve your own overtime request.');
    if(message.includes('admin_approval_required'))return fail(403,'admin_approval_required','Manager overtime must be approved by an admin.');
    if(message.includes('manager_approval_required'))return fail(403,'manager_approval_required','Receptionist overtime must be approved by a manager or admin.');
    if(message.includes('forbidden'))return fail(403,'forbidden','You are not authorised to review this branch request.');
    return dbFail(error);
  }
  return ok({ id: body.data.requestId, status: finalStatus });
}
