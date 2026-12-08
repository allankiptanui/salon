import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { fail, ok } from '@/lib/api';
import { getSession } from '@/lib/session';
import { rateLimit } from '@/lib/rate-limit';

const bodySchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('open'), branchId: z.string().uuid(), openingFloat: z.number().int().min(0).max(1_000_000) }),
  z.object({ action: z.literal('decide_open'), requestId: z.string().uuid(), approved: z.boolean(), note: z.string().trim().max(500).optional() }),
  z.object({ action: z.literal('expense'), sessionId: z.string().uuid(), amount: z.number().int().min(1).max(1_000_000), category: z.string().trim().min(2).max(80), note: z.string().trim().min(3).max(500), idempotencyKey: z.string().min(8).max(100) }),
  z.object({ action: z.literal('close'), sessionId: z.string().uuid(), counted: z.number().int().min(0).max(10_000_000), note: z.string().trim().max(500).optional() }),
  z.object({ action: z.literal('reconcile'), branchId: z.string().uuid(), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), counted: z.number().int().min(0).max(10_000_000), note: z.string().trim().max(500).optional() }),
  z.object({ action: z.literal('refund'), paymentId: z.string().uuid(), sessionId: z.string().uuid().optional(), reason: z.string().trim().min(5).max(500), reference: z.string().trim().max(100).optional(), cashReturned: z.boolean().optional().default(false) }),
  z.object({ action: z.literal('decide_refund'), requestId: z.string().uuid(), sessionId: z.string().uuid().optional(), approved: z.boolean(), cashReturned: z.boolean().optional().default(false), note: z.string().trim().max(500).optional() }),\n  z.object({ action: z.literal('decide_expense'), requestId: z.string().uuid(), approved: z.boolean(), note: z.string().trim().max(500).optional() })
]);

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return fail(401, 'unauthorized', 'Please sign in.');
  if (!['receptionist', 'manager', 'admin'].includes(session.role)) return fail(403, 'forbidden', 'You do not have branch cash access.');
  if (!(await rateLimit(`${session.userId}:cash-operations`, 40, 60_000))) return fail(429, 'rate_limited', 'Too many cash updates. Try again shortly.');
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, 'invalid', 'Check the cash operation details.');
  const body = parsed.data;
  const db = admin();

  if (body.action === 'open') {
    if (!['manager','receptionist'].includes(session.role)) return fail(403, 'cashier_role_required', 'Only receptionists and managers can open a cash drawer.');
    if (!session.branchIds.includes(body.branchId)) return fail(403, 'branch_forbidden', 'You cannot open a drawer outside your assigned branches.');
    if (session.role === 'receptionist') {
      const {data:openDrawer,error:openError}=await db.from('cash_drawer_sessions').select('id')
        .eq('salon_id',session.salonId).eq('branch_id',body.branchId).is('closed_at',null).maybeSingle();
      if(openError)return fail(500,'drawer_unavailable','Could not verify the branch cash drawer.');
      if(openDrawer)return fail(409,'drawer_already_open','A cash drawer is already open for this branch.');
      const {data:existing,error:existingError}=await db.from('cash_drawer_open_requests').select('id')
        .eq('salon_id',session.salonId).eq('branch_id',body.branchId).eq('status','pending').maybeSingle();
      if(existingError)return fail(500,'drawer_request_unavailable','Could not check the drawer opening request.');
      if(existing)return ok({requestId:existing.id,status:'pending_approval'},202);
      const {data:request,error:requestError}=await db.from('cash_drawer_open_requests').insert({
        salon_id:session.salonId,branch_id:body.branchId,requested_by:session.userId,opening_float:body.openingFloat
      }).select('id').single();
      if(requestError)return cashError(requestError.message);
      const {data:assignments}=await db.from('salon_branch_assignments').select('user_id')
        .eq('salon_id',session.salonId).eq('branch_id',body.branchId).eq('active',true);
      const ids=(assignments??[]).map((x:any)=>x.user_id);
      if(ids.length)await db.from('notifications').insert(ids.map((userId:string)=>({user_id:userId,salon_id:session.salonId,
        title:'Cash drawer opening approval required',body:'A receptionist requested authorisation to open the branch cash drawer.'})));
      await db.from('audit_logs').insert({actor_id:session.userId,salon_id:session.salonId,action:'cash.drawer_open.requested',
        entity:'cash_drawer_open_request',entity_id:request.id,meta:{branch_id:body.branchId,opening_float:body.openingFloat}});
      return ok({requestId:request.id,status:'pending_approval'},202);
    }
    const { data, error } = await db.rpc('open_cash_drawer_for_salon', {
      p_actor: session.userId, p_salon: session.salonId, p_branch: body.branchId, p_opening_float: body.openingFloat
    });
    if (error) return cashError(error.message);
    return ok({ sessionId: data, status: 'open' }, 201);
  }

  if (body.action === 'expense') {
    const { data: drawer, error: drawerError } = await db.from('cash_drawer_sessions')
      .select('branch_id').eq('id', body.sessionId).eq('salon_id', session.salonId).is('closed_at', null).maybeSingle();
    if (drawerError) return fail(500, 'drawer_unavailable', 'Could not verify the cash drawer.');
    if (!drawer || !session.branchIds.includes(drawer.branch_id)) return fail(403, 'branch_forbidden', 'You cannot record expenses for this drawer.');
    if (session.role === 'receptionist') {
      const { data: limit, error: limitError } = await db.from('cash_expense_limits')
        .select('limit_amount,active').eq('salon_id',session.salonId).eq('branch_id',drawer.branch_id)
        .eq('category',body.category).maybeSingle();
      if (limitError) return fail(500,'expense_limit_unavailable','Could not verify the branch expense approval limit.');
      if (!limit || !limit.active) return fail(409,'expense_limit_not_configured','This expense category has no active limit for the branch. Ask an administrator to configure it.');
      if (body.amount > limit.limit_amount) {
        const {data:existing,error:existingError}=await db.from('cash_expense_approval_requests')
          .select('id,amount,category,status').eq('salon_id',session.salonId).eq('session_id',body.sessionId)
          .eq('idempotency_key',body.idempotencyKey).maybeSingle();
        if(existingError)return fail(500,'expense_request_unavailable','Could not check the expense request.');
        if(existing) {
          if(existing.amount!==body.amount||existing.category!==body.category)return fail(409,'idempotency_key_conflict','This submission key was already used for different expense details.');
          return ok({requestId:existing.id,status:existing.status,approvalRequired:true},202);
        }
        const {data:request,error:requestError}=await db.from('cash_expense_approval_requests').insert({
          salon_id:session.salonId,branch_id:drawer.branch_id,session_id:body.sessionId,requested_by:session.userId,
          amount:body.amount,category:body.category,note:body.note,idempotency_key:body.idempotencyKey
        }).select('id').single();
        if(requestError)return cashError(requestError.message);
        await db.from('notifications').insert({user_id:session.userId,salon_id:session.salonId,title:'Expense approval requested',body:'Your expense request is awaiting manager approval.'});
        const {data:managers}=await db.from('salon_branch_assignments').select('user_id')
          .eq('salon_id',session.salonId).eq('branch_id',drawer.branch_id).eq('active',true);
        const managerIds=(managers??[]).map((x:any)=>x.user_id);
        if(managerIds.length) await db.from('notifications').insert(managerIds.map((userId:string)=>({
          user_id:userId,salon_id:session.salonId,title:'Cash expense approval required',
          body:'A receptionist submitted a branch expense above the configured category limit.'
        })));
        await db.from('audit_logs').insert({actor_id:session.userId,salon_id:session.salonId,action:'cash.expense.approval_requested',
          entity:'cash_expense_approval_request',entity_id:request.id,meta:{branch_id:drawer.branch_id,amount:body.amount,category:body.category,limit:limit.limit_amount}});
        return ok({requestId:request.id,status:'pending',approvalRequired:true},202);
      }
    }
    const { data, error } = await db.rpc('add_cash_expense_for_salon', {
      p_actor: session.userId, p_salon: session.salonId, p_session: body.sessionId,
      p_amount: body.amount, p_category: body.category, p_note: body.note, p_idempotency_key: body.idempotencyKey
    });
    if (error) return cashError(error.message);
    return ok({ entryId: data, approvalRequired: false }, 201);
  }

  if (body.action === 'close') {
    if (!['manager','receptionist'].includes(session.role)) return fail(403, 'cashier_role_required', 'Only receptionists and managers can close a cash drawer.');
    const { data, error } = await db.rpc('close_cash_drawer_for_salon', {
      p_actor: session.userId, p_salon: session.salonId, p_session: body.sessionId,
      p_counted: body.counted, p_note: body.note ?? null
    });
    if (error) return cashError(error.message);
    return ok(Array.isArray(data) ? data[0] : data);
  }

  if (body.action === 'reconcile') {
    if (!['manager', 'admin'].includes(session.role)) return fail(403, 'forbidden', 'Only managers and administrators can reconcile the branch day.');
    if (!session.branchIds.includes(body.branchId)) return fail(403, 'branch_forbidden', 'You cannot reconcile a branch outside your assignment.');
    const { data, error } = await db.rpc('reconcile_branch_cash_day_for_salon', {
      p_actor: session.userId, p_salon: session.salonId, p_branch: body.branchId,
      p_date: body.date, p_counted: body.counted, p_note: body.note ?? null
    });
    if (error) return cashError(error.message);
    return ok(Array.isArray(data) ? data[0] : data, 201);
  }

  if (body.action === 'refund') {
    if (!['manager', 'admin'].includes(session.role)) return fail(403, 'forbidden', 'Only managers and administrators can refund cash payments.');
    const { data: payment, error: paymentError } = await db.from('salon_payments')
      .select('id,branch_id,provider,status').eq('id', body.paymentId).eq('salon_id', session.salonId).maybeSingle();
    if (paymentError) return fail(500, 'payment_unavailable', 'Could not verify the payment.');
    if (!payment || payment.provider !== 'cash' || payment.status !== 'succeeded') return fail(409, 'payment_not_refundable', 'Only successful cash payments can be refunded here.');
    if (!session.branchIds.includes(payment.branch_id)) return fail(403, 'branch_forbidden', 'You cannot refund a payment from this branch.');
    const { data, error } = await db.rpc('request_cash_refund_for_salon', {
      p_actor: session.userId, p_salon: session.salonId, p_payment: body.paymentId, p_reason: body.reason
    });
    if (!error) {
      const request = Array.isArray(data) ? data[0] : data;
      return ok({ status: request?.status ?? 'pending', requestId: request?.request_id ?? null, amount: request?.amount ?? null }, 202);
    }
    if (!error.message.includes('refund_requires_drawer_action')) return cashError(error.message);
    if (!body.sessionId) return fail(409, 'drawer_required', 'Open the original branch cash drawer before paying this cash refund.');
    const { data: drawer, error: drawerError } = await db.from('cash_drawer_sessions')
      .select('branch_id').eq('id', body.sessionId).eq('salon_id', session.salonId).is('closed_at', null).maybeSingle();
    if (drawerError) return fail(500, 'drawer_unavailable', 'Could not verify the cash drawer.');
    if (!drawer || drawer.branch_id !== payment.branch_id) return fail(409, 'branch_mismatch', 'The refund must be paid from an open drawer at the original collecting branch.');
    if (!body.cashReturned) return fail(400, 'cash_return_confirmation_required', 'Confirm that the physical cash refund has been handed to the customer.');
    const { error: refundError } = await db.rpc('complete_cash_refund_for_salon', {
      p_actor: session.userId, p_salon: session.salonId, p_payment: body.paymentId,
      p_reason: body.reason, p_session: body.sessionId, p_reference: body.reference ?? null, p_cash_returned: body.cashReturned
    });
    if (refundError) return cashError(refundError.message);
    return ok({ paymentId: body.paymentId, status: 'refunded' }, 201);
  }

  if (body.action === 'decide_open') {
    if (!['manager','admin'].includes(session.role)) return fail(403,'forbidden','Only a manager or administrator can approve a cashier drawer opening.');
    const {error}=await db.rpc('decide_cash_drawer_open_request_for_salon',{
      p_actor:session.userId,p_salon:session.salonId,p_request:body.requestId,p_approve:body.approved,p_note:body.note??null
    });
    if(error)return cashError(error.message);
    return ok({requestId:body.requestId,status:body.approved?'approved':'rejected'});
  }

  if (body.action === 'decide_expense') {
    if (!['manager','admin'].includes(session.role)) return fail(403,'forbidden','Only a manager or administrator can decide a cash expense request.');
    const {error}=await db.rpc('decide_cash_expense_request_for_salon',{
      p_actor:session.userId,p_salon:session.salonId,p_request:body.requestId,p_approve:body.approved,p_note:body.note??null
    });
    if(error) return cashError(error.message);
    return ok({requestId:body.requestId,status:body.approved?'approved':'rejected'});
  }

  if (body.action === 'decide_refund') {
    if (session.role !== 'admin') return fail(403, 'forbidden', 'Only administrators can decide refund requests.');
    const { data: request, error: requestError } = await db.from('cash_refund_requests')
      .select('branch_id').eq('id', body.requestId).eq('salon_id', session.salonId).maybeSingle();
    if (requestError) return fail(500, 'refund_request_unavailable', 'Could not load the refund request.');
    if (!request) return fail(404, 'not_found', 'Refund request not found.');
    if (!session.branchIds.includes(request.branch_id)) return fail(403, 'branch_forbidden', 'You cannot approve refunds for this branch.');
    if (body.approved && !body.sessionId) return fail(400, 'drawer_required', 'Select the branch cash drawer to pay the approved refund.');
    if (body.approved && !body.cashReturned) return fail(400, 'cash_return_confirmation_required', 'Confirm that the physical cash refund has been handed to the customer.');
    const { error } = await db.rpc('approve_cash_refund_for_salon', {
      p_actor: session.userId, p_salon: session.salonId, p_request: body.requestId,
      p_session: body.sessionId ?? null, p_approved: body.approved, p_note: body.note ?? null, p_cash_returned: body.cashReturned
    });
    if (error) return cashError(error.message);
    return ok({ requestId: body.requestId, status: body.approved ? 'approved' : 'rejected' });
  }
  return fail(400, 'invalid', 'Unsupported cash operation.');
}

function cashError(message: string) {
  if (message.includes('forbidden')) return fail(403, 'forbidden', 'You do not have permission for this branch cash operation.');
  if (message.includes('drawer_already_open')) return fail(409, 'drawer_already_open', 'A cash drawer is already open for this branch.');
  if (message.includes('drawer_required')) return fail(409, 'drawer_required', 'An open cash drawer is required for this operation.');
  if (message.includes('insufficient_drawer_cash')) return fail(409, 'insufficient_drawer_cash', 'The drawer does not contain enough cash for this expense or refund. Reconcile the till or wait for more collections.');
  if (message.includes('idempotency_key_conflict')) return fail(409, 'idempotency_key_conflict', 'This request key was already used for a different cash operation.');
  if (message.includes('drawer_not_open')) return fail(409, 'drawer_not_open', 'This cash drawer is already closed.');
  if (message.includes('open_drawers_remain')) return fail(409, 'open_drawers_remain', 'Close all branch cash drawers before daily reconciliation.');
  if (message.includes('day_already_reconciled')) return fail(409, 'day_already_reconciled', 'This branch day has already been reconciled.');
  if (message.includes('no_cash_sessions_for_day')) return fail(409, 'no_cash_sessions_for_day', 'There are no cash drawer sessions for this branch and date.');
  if (message.includes('cash_return_confirmation_required')) return fail(400, 'cash_return_confirmation_required', 'Confirm that the physical cash refund has been handed to the customer.');
  if (message.includes('refund_limit_exceeded')) return fail(403, 'refund_limit_exceeded', 'This refund exceeds the manager limit and must be approved by an administrator.');
  if (message.includes('cash_payment_not_refundable')) return fail(409, 'cash_payment_not_refundable', 'Only a successful cash payment can be refunded.');
  if (message.includes('refund_already_pending')) return fail(409, 'refund_already_pending', 'A refund request is already awaiting a decision.');
  if (message.includes('cannot_self_approve')) return fail(409, 'cannot_self_approve', 'The person who submitted an expense cannot approve it.');
  if (message.includes('request_not_pending')) return fail(409, 'request_not_pending', 'This expense request has already been decided.');
  if (message.includes('refund_not_pending')) return fail(409, 'refund_not_pending', 'This refund request has already been decided.');
  if (message.includes('invalid_expense')) return fail(400, 'invalid_expense', 'Check the expense amount, category and description.');
  if (message.includes('invalid_cash_count')) return fail(400, 'invalid_cash_count', 'Enter a valid counted cash amount.');
  if (message.includes('invalid_opening_float')) return fail(400, 'invalid_opening_float', 'Enter a valid opening float.');
  if (message.includes('invalid_refund_reason')) return fail(400, 'invalid_refund_reason', 'Provide a clear refund reason.');
  if (message.includes('not_found')) return fail(404, 'not_found', 'Cash record not found.');
  console.error('[cash-operations] database operation failed:', message);
  return fail(500, 'cash_operation_failed', 'The cash operation could not be completed.');
}
