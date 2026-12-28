import type { Session } from '@/lib/session';

type CountQuery = PromiseLike<{ count: number | null; error: { message: string } | null }>;

async function count(query: CountQuery, label: string): Promise<number> {
  const result = await query;
  if (result.error) {
    console.error(`[request-inbox] ${label} count failed:`, result.error.message);
    return 0;
  }
  return result.count ?? 0;
}

/** Counts only work owned by, assigned to, or explicitly awaiting this role. */
export async function getRoleRequestCount(db: any, session: Session): Promise<number> {
  const salon = session.salonId;
  const branches = session.branchIds;
  const user = session.userId;
  const open = ['submitted', 'under_review', 'awaiting_information', 'in_progress'];
  const counts: Promise<number>[] = [];

  if (session.role === 'customer') {
    counts.push(count(db.from('customer_family_link_requests').select('id', { count: 'exact', head: true })
      .eq('salon_id', salon).eq('guardian_user_id', user).eq('status', 'pending'), 'customer family links'));
    counts.push(count(db.from('appointment_replacement_requests').select('id', { count: 'exact', head: true })
      .eq('salon_id', salon).eq('requested_by', user).eq('customer_status', 'pending'), 'customer replacement requests'));
    counts.push(count(db.from('appointment_replacement_requests').select('id,appointments!inner(customer_id)', { count: 'exact', head: true })
      .eq('salon_id', salon).eq('appointments.customer_id', user).neq('requested_by', user).eq('customer_status', 'pending'), 'customer replacement responses'));
  }

  if (session.role === 'staff') {
    counts.push(count(db.from('staff_overtime_requests').select('id', { count: 'exact', head: true }).eq('salon_id', salon).eq('staff_id', user).in('status', ['pending', 'needs_admin_approval']), 'staff overtime'));
    counts.push(count(db.from('staff_time_off_requests').select('id', { count: 'exact', head: true }).eq('salon_id', salon).eq('staff_id', user).eq('status', 'pending'), 'staff time off'));
    counts.push(count(db.from('staff_break_extension_requests').select('id', { count: 'exact', head: true }).eq('salon_id', salon).eq('staff_id', user).eq('status', 'pending'), 'staff break extensions'));
    counts.push(count(db.from('staff_break_return_requests').select('id', { count: 'exact', head: true }).eq('salon_id', salon).eq('staff_id', user).eq('status', 'pending'), 'staff break returns'));
    counts.push(count(db.from('staff_break_correction_requests').select('id', { count: 'exact', head: true }).eq('salon_id', salon).eq('staff_id', user).eq('status', 'pending'), 'staff break corrections'));
    counts.push(count(db.from('staff_attendance_correction_requests').select('id', { count: 'exact', head: true }).eq('salon_id', salon).eq('staff_id', user).eq('status', 'pending'), 'staff attendance corrections'));
    counts.push(count(db.from('staff_missed_clock_in_requests').select('id', { count: 'exact', head: true }).eq('salon_id', salon).eq('staff_id', user).eq('status', 'pending'), 'staff missed clock-ins'));
    counts.push(count(db.from('staff_early_start_requests').select('id', { count: 'exact', head: true }).eq('salon_id', salon).eq('staff_id', user).in('status', ['pending', 'needs_review']), 'staff early starts'));
    counts.push(count(db.from('staff_transfer_requests').select('id', { count: 'exact', head: true }).eq('salon_id', salon).eq('staff_id', user).eq('status', 'pending'), 'staff transfers'));
  }

  if (session.role === 'receptionist') {
    counts.push(count(db.from('staff_break_extension_requests').select('id', { count: 'exact', head: true }).eq('salon_id', salon).in('branch_id', branches).eq('reviewer_role', 'receptionist').eq('status', 'pending'), 'reception break extensions'));
    counts.push(count(db.from('staff_break_return_requests').select('id', { count: 'exact', head: true }).eq('salon_id', salon).in('branch_id', branches).eq('status', 'pending'), 'reception break returns'));
    counts.push(count(db.from('staff_break_correction_requests').select('id', { count: 'exact', head: true }).eq('salon_id', salon).in('branch_id', branches).eq('status', 'pending').is('escalated_at', null), 'reception break corrections'));
    counts.push(count(db.from('staff_attendance_correction_requests').select('id', { count: 'exact', head: true }).eq('salon_id', salon).in('branch_id', branches).eq('status', 'pending'), 'reception attendance corrections'));
    counts.push(count(db.from('staff_missed_clock_in_requests').select('id', { count: 'exact', head: true }).eq('salon_id', salon).in('branch_id', branches).eq('status', 'pending'), 'reception missed clock-ins'));
    counts.push(count(db.from('appointment_followups').select('id', { count: 'exact', head: true }).eq('salon_id', salon).eq('assigned_to', user).in('status', ['open', 'pending', 'in_progress']), 'reception follow-ups'));
  }

  if (session.role === 'manager') {
    counts.push(count(db.from('staff_overtime_requests').select('id', { count: 'exact', head: true }).eq('salon_id', salon).in('branch_id', branches).eq('status', 'pending'), 'manager overtime'));
    counts.push(count(db.from('staff_time_off_requests').select('id', { count: 'exact', head: true }).eq('salon_id', salon).in('branch_id', branches).eq('status', 'pending'), 'manager time off'));
    counts.push(count(db.from('staff_break_extension_requests').select('id', { count: 'exact', head: true }).eq('salon_id', salon).in('branch_id', branches).eq('reviewer_role', 'manager').eq('status', 'pending'), 'manager break extensions'));
    counts.push(count(db.from('staff_break_correction_requests').select('id', { count: 'exact', head: true }).eq('salon_id', salon).in('branch_id', branches).eq('status', 'pending').not('escalated_at', 'is', null), 'manager break corrections'));
    counts.push(count(db.from('staff_attendance_correction_requests').select('id', { count: 'exact', head: true }).eq('salon_id', salon).in('branch_id', branches).eq('status', 'pending'), 'manager attendance corrections'));
    counts.push(count(db.from('staff_missed_clock_in_requests').select('id', { count: 'exact', head: true }).eq('salon_id', salon).in('branch_id', branches).eq('status', 'pending'), 'manager missed clock-ins'));
    counts.push(count(db.from('staff_early_start_requests').select('id', { count: 'exact', head: true }).eq('salon_id', salon).in('branch_id', branches).in('status', ['pending', 'needs_review']), 'manager early starts'));
    counts.push(count(db.from('appointment_replacement_requests').select('id', { count: 'exact', head: true }).eq('salon_id', salon).in('branch_id', branches).eq('manager_status', 'pending'), 'manager replacements'));
    counts.push(count(db.from('cash_expense_approval_requests').select('id', { count: 'exact', head: true }).eq('salon_id', salon).in('branch_id', branches).eq('status', 'pending'), 'manager expense approvals'));
    counts.push(count(db.from('cash_drawer_open_requests').select('id', { count: 'exact', head: true }).eq('salon_id', salon).in('branch_id', branches).eq('status', 'pending'), 'manager drawer approvals'));
    counts.push(count(db.from('cash_refund_requests').select('id', { count: 'exact', head: true }).eq('salon_id', salon).in('branch_id', branches).eq('status', 'pending'), 'manager refunds'));
    counts.push(count(db.from('manager_requests').select('id', { count: 'exact', head: true }).eq('salon_id', salon).eq('submitted_by', user).in('origin_branch_id', branches).in('status', open), 'manager submitted requests'));
  }

  if (session.role === 'admin') {
    counts.push(count(db.from('manager_requests').select('id', { count: 'exact', head: true }).eq('salon_id', salon).in('status', open)
      .or(`assigned_admin_id.is.null,assigned_admin_id.eq.${user}`), 'admin assigned manager requests'));
    counts.push(count(db.from('staff_overtime_requests').select('id', { count: 'exact', head: true }).eq('salon_id', salon).in('branch_id', branches).eq('status', 'needs_admin_approval'), 'admin overtime escalations'));
    if (session.authority === 'owner') {
      counts.push(count(db.from('admin_approval_requests').select('id', { count: 'exact', head: true }).eq('salon_id', salon).eq('status', 'pending'), 'owner approvals'));
    } else {
      counts.push(count(db.from('admin_approval_requests').select('id', { count: 'exact', head: true }).eq('salon_id', salon).eq('requested_by', user).eq('status', 'pending'), 'admin submitted approvals'));
    }
  }

  const results = await Promise.all(counts);
  return results.reduce((total, value) => total + value, 0);
}
