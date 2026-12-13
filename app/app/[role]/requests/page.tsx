import Link from 'next/link';
import { requireRole } from '@/lib/session';
import { admin } from '@/lib/supabase/admin';
import { PageHeader } from '@/components/ui/page-header';
import { ManagerRequests } from '@/components/manager-requests';

export const dynamic = 'force-dynamic';

type Queue = { title: string; description: string; href: string; count: number };
async function queueCount(query: any, label: string): Promise<number> {
  const { count, error } = await query;
  if (error) {
    console.error('[request-inbox]', label, error.message);
    return 0;
  }
  return count ?? 0;
}

export default async function RequestsPage() {
  const s = await requireRole(['customer', 'staff', 'receptionist', 'manager', 'admin']);
  const db = admin();
  const salon = s.salonId;
  const user = s.userId;
  const branches = s.branchIds;
  const queues: Queue[] = [];
  const add = async (title: string, description: string, href: string, query: any, key: string) => {
    const count = await queueCount(query, key);
    if (count > 0) queues.push({ title, description, href, count });
  };

  if (s.role === 'customer') {
    await Promise.all([
      add('Stylist change requests', 'Requests you submitted and stylist changes awaiting your response.', '/app/customer/replacements',
        db.from('appointment_replacement_requests').select('id', { count: 'exact', head: true }).eq('salon_id', salon).eq('requested_by', user).eq('customer_status', 'pending'), 'customer replacements'),
      add('Stylist changes awaiting your response', 'A stylist has requested a change to one of your appointments.', '/app/customer/replacements',
        db.from('appointment_replacement_requests').select('id,appointments!inner(customer_id)', { count: 'exact', head: true }).eq('salon_id', salon).eq('appointments.customer_id', user).neq('requested_by', user).eq('customer_status', 'pending'), 'customer replacement responses'),
      add('Family profile requests', 'Family profile links awaiting your response.', '/app/customer/family',
        db.from('customer_family_link_requests').select('id', { count: 'exact', head: true }).eq('salon_id', salon).eq('guardian_user_id', user).eq('status', 'pending'), 'customer family links')
    ]);
  }

  if (s.role === 'staff') {
    await Promise.all([
      add('Overtime requests', 'Your overtime requests awaiting a decision.', '/app/staff/workforce', db.from('staff_overtime_requests').select('id', { count: 'exact', head: true }).eq('salon_id', salon).eq('staff_id', user).in('status', ['pending', 'needs_admin_approval']), 'staff overtime'),
      add('Leave requests', 'Your time-off requests awaiting review.', '/app/staff/workforce', db.from('staff_time_off_requests').select('id', { count: 'exact', head: true }).eq('salon_id', salon).eq('staff_id', user).eq('status', 'pending'), 'staff time off'),
      add('Break extension requests', 'Your break extension requests awaiting a decision.', '/app/staff/workforce', db.from('staff_break_extension_requests').select('id', { count: 'exact', head: true }).eq('salon_id', salon).eq('staff_id', user).eq('status', 'pending'), 'staff break extensions'),
      add('Break return requests', 'Your break return requests awaiting a response.', '/app/staff/workforce', db.from('staff_break_return_requests').select('id', { count: 'exact', head: true }).eq('salon_id', salon).eq('staff_id', user).eq('status', 'pending'), 'staff break returns'),
      add('Break corrections', 'Your break time corrections awaiting review.', '/app/staff/workforce', db.from('staff_break_correction_requests').select('id', { count: 'exact', head: true }).eq('salon_id', salon).eq('staff_id', user).eq('status', 'pending'), 'staff break corrections'),
      add('Early-start requests', 'Your early-start requests awaiting a decision.', '/app/staff/workforce', db.from('staff_early_start_requests').select('id', { count: 'exact', head: true }).eq('salon_id', salon).eq('staff_id', user).in('status', ['pending', 'needs_review']), 'staff early starts'),
      add('Attendance corrections', 'Your clock-in or clock-out records awaiting review.', '/app/staff/workforce', db.from('staff_attendance_correction_requests').select('id', { count: 'exact', head: true }).eq('salon_id', salon).eq('staff_id', user).eq('status', 'pending'), 'staff attendance corrections'),
      add('Missed clock-in requests', 'Attendance exceptions awaiting a decision.', '/app/staff/workforce', db.from('staff_missed_clock_in_requests').select('id', { count: 'exact', head: true }).eq('salon_id', salon).eq('staff_id', user).eq('status', 'pending'), 'staff missed clock-ins'),
      add('Branch transfer requests', 'Your branch transfer requests awaiting review.', '/app/staff/workforce', db.from('staff_transfer_requests').select('id', { count: 'exact', head: true }).eq('salon_id', salon).eq('staff_id', user).eq('status', 'pending'), 'staff transfers')
    ]);
  }

  if (s.role === 'receptionist') {
    await Promise.all([
      add('Break extension requests', 'Staff requests assigned to reception for review.', '/app/receptionist/workforce', db.from('staff_break_extension_requests').select('id', { count: 'exact', head: true }).eq('salon_id', salon).in('branch_id', branches).eq('reviewer_role', 'receptionist').eq('status', 'pending'), 'reception break extensions'),
      add('Break return requests', 'Staff return requests awaiting reception response.', '/app/receptionist/workforce', db.from('staff_break_return_requests').select('id', { count: 'exact', head: true }).eq('salon_id', salon).in('branch_id', branches).eq('status', 'pending'), 'reception break returns'),
      add('Break corrections', 'Unescalated corrections assigned to the receptionist review stage.', '/app/receptionist/workforce', db.from('staff_break_correction_requests').select('id', { count: 'exact', head: true }).eq('salon_id', salon).in('branch_id', branches).eq('status', 'pending').is('escalated_at', null), 'reception break corrections'),
      add('Attendance corrections', 'Branch attendance corrections awaiting reception review.', '/app/receptionist/workforce', db.from('staff_attendance_correction_requests').select('id', { count: 'exact', head: true }).eq('salon_id', salon).in('branch_id', branches).eq('status', 'pending'), 'reception attendance corrections'),
      add('Missed clock-in requests', 'Branch clock-in exceptions awaiting review.', '/app/receptionist/workforce', db.from('staff_missed_clock_in_requests').select('id', { count: 'exact', head: true }).eq('salon_id', salon).in('branch_id', branches).eq('status', 'pending'), 'reception missed clock-ins'),
      add('Assigned customer follow-ups', 'Customer follow-ups assigned directly to you.', '/app/receptionist/followups', db.from('appointment_followups').select('id', { count: 'exact', head: true }).eq('salon_id', salon).eq('assigned_to', user).in('status', ['open', 'pending', 'in_progress']), 'reception follow-ups')
    ]);
  }

  if (s.role === 'manager') {
    await Promise.all([
      add('Overtime approvals', 'Staff overtime requests from your assigned branches.', '/app/manager/workforce', db.from('staff_overtime_requests').select('id', { count: 'exact', head: true }).eq('salon_id', salon).in('branch_id', branches).eq('status', 'pending'), 'manager overtime'),
      add('Leave approvals', 'Staff time-off requests awaiting your decision.', '/app/manager/workforce', db.from('staff_time_off_requests').select('id', { count: 'exact', head: true }).eq('salon_id', salon).in('branch_id', branches).eq('status', 'pending'), 'manager time off'),
      add('Break extension approvals', 'Break requests routed to manager review.', '/app/manager/workforce', db.from('staff_break_extension_requests').select('id', { count: 'exact', head: true }).eq('salon_id', salon).in('branch_id', branches).eq('reviewer_role', 'manager').eq('status', 'pending'), 'manager break extensions'),
      add('Break correction escalations', 'Corrections escalated from reception to management.', '/app/manager/workforce', db.from('staff_break_correction_requests').select('id', { count: 'exact', head: true }).eq('salon_id', salon).in('branch_id', branches).eq('status', 'pending').not('escalated_at', 'is', null), 'manager break escalations'),
      add('Attendance corrections', 'Branch attendance corrections awaiting manager review.', '/app/manager/workforce', db.from('staff_attendance_correction_requests').select('id', { count: 'exact', head: true }).eq('salon_id', salon).in('branch_id', branches).eq('status', 'pending'), 'manager attendance corrections'),
      add('Missed clock-in requests', 'Branch clock-in exceptions awaiting manager review.', '/app/manager/workforce', db.from('staff_missed_clock_in_requests').select('id', { count: 'exact', head: true }).eq('salon_id', salon).in('branch_id', branches).eq('status', 'pending'), 'manager missed clock-ins'),
      add('Early-start requests', 'Early-start requests awaiting management review.', '/app/manager/workforce', db.from('staff_early_start_requests').select('id', { count: 'exact', head: true }).eq('salon_id', salon).in('branch_id', branches).in('status', ['pending', 'needs_review']), 'manager early starts'),
      add('Appointment replacement approvals', 'Stylist replacement requests awaiting your decision.', '/app/manager/replacements', db.from('appointment_replacement_requests').select('id', { count: 'exact', head: true }).eq('salon_id', salon).in('branch_id', branches).eq('manager_status', 'pending'), 'manager replacements'),
      add('Expense approvals', 'Cash expenses awaiting your decision.', '/app/manager/cash', db.from('cash_expense_approval_requests').select('id', { count: 'exact', head: true }).eq('salon_id', salon).in('branch_id', branches).eq('status', 'pending'), 'manager cash expenses'),
      add('Drawer opening approvals', 'Receptionist drawer opening requests awaiting your decision.', '/app/manager/cash', db.from('cash_drawer_open_requests').select('id', { count: 'exact', head: true }).eq('salon_id', salon).in('branch_id', branches).eq('status', 'pending'), 'manager drawer openings'),
      add('Refund approvals', 'Refund requests awaiting your decision within your authority.', '/app/manager/cash', db.from('cash_refund_requests').select('id', { count: 'exact', head: true }).eq('salon_id', salon).in('branch_id', branches).eq('status', 'pending'), 'manager refunds'),
      add('Manager requests awaiting admin', 'Requests you submitted that are still open.', '/app/manager/requests', db.from('manager_requests').select('id', { count: 'exact', head: true }).eq('salon_id', salon).eq('submitted_by', user).in('origin_branch_id', branches).in('status', ['submitted', 'under_review', 'awaiting_information', 'in_progress']), 'manager submitted requests')
    ]);
  }

  if (s.role === 'admin') {
    await Promise.all([
      add('Manager requests assigned to you', 'Unassigned admin-team requests and requests assigned specifically to you.', '/app/admin/requests', db.from('manager_requests').select('id', { count: 'exact', head: true }).eq('salon_id', salon).in('status', ['submitted', 'under_review', 'awaiting_information', 'in_progress']).or(`assigned_admin_id.is.null,assigned_admin_id.eq.${user}`), 'admin manager requests'),
      add('Overtime escalations', 'Staff overtime cases explicitly escalated for admin review.', '/app/admin/workforce', db.from('staff_overtime_requests').select('id', { count: 'exact', head: true }).eq('salon_id', salon).in('branch_id', branches).eq('status', 'needs_admin_approval'), 'admin overtime escalations'),
      ...(s.authority === 'owner' ? [await queueCount(db.from('admin_approval_requests').select('id', { count: 'exact', head: true }).eq('salon_id', salon).eq('status', 'pending'), 'owner approvals')].map(count => ({ title: 'Owner approvals', description: 'High-risk actions awaiting your approval.', href: '/app/admin/approvals', count })) : [])
    ]);
  }

  const total = queues.reduce((sum, item) => sum + item.count, 0);
  let managerRequestProps: { requests: any[]; branches: any[]; admins: any[]; canManage: boolean } | null = null;
  if (s.role === 'manager' || s.role === 'admin') {
    let branchQuery = db.from('salon_branches').select('id,name,code').eq('salon_id', salon).eq('active', true);
    if (s.role === 'manager') branchQuery = branchQuery.in('id', branches);
    let requestQuery = db.from('manager_requests')
      .select('id,origin_branch_id,request_type,priority,title,description,status,response,assigned_admin_id,incident_category,incident_occurred_at,resolution_summary,resolved_at,updated_at,created_at,salon_branches!manager_requests_branch_fk(name,code)')
      .eq('salon_id', salon);
    if (s.role === 'manager') requestQuery = requestQuery.eq('submitted_by', user).in('origin_branch_id', branches);
    else requestQuery = requestQuery.in('status', ['submitted', 'under_review', 'awaiting_information', 'in_progress']).or(`assigned_admin_id.is.null,assigned_admin_id.eq.${user}`);
    const [{ data: branchRows }, { data: requests, error: requestError }] = await Promise.all([
      branchQuery.order('name'), requestQuery.order('created_at', { ascending: false }).limit(200)
    ]);
    if (requestError) console.error('[request-inbox-manager-requests]', requestError.message);
    let admins: any[] = [];
    if (s.role === 'admin') {
      const { data: members } = await db.from('salon_memberships').select('user_id').eq('salon_id', salon).in('role', ['admin', 'owner']).eq('active', true);
      const ids = [...new Set((members ?? []).map((m: any) => m.user_id))];
      if (ids.length) {
        const { data } = await db.from('profiles').select('id,full_name,email').in('id', ids).is('suspended_at', null).is('deleted_at', null).order('full_name');
        admins = data ?? [];
      }
    }
    managerRequestProps = { requests: requests ?? [], branches: branchRows ?? [], admins, canManage: s.role === 'admin' };
  }

  return <>
    <PageHeader title="Requests & approvals" description="Only requests submitted by you, assigned to you, or routed to your authorised role and branch appear here." />
    <section className="mt-5">
      <div className="mb-3 flex items-center justify-between gap-3"><h2 className="label">Your request queues</h2><span className="text-sm text-muted">{total} outstanding</span></div>
      {!queues.length ? <p className="card text-sm text-muted">There are no requests currently assigned to you or awaiting your response.</p> : <div className="grid gap-3 sm:grid-cols-2">
        {queues.map(item => <Link key={item.title} href={item.href} className="card flex items-center justify-between gap-3 transition hover:border-brand/40">
          <div><p className="font-semibold">{item.title}</p><p className="mt-1 text-sm text-muted">{item.description}</p></div>
          <span className="rounded-full bg-brand/10 px-3 py-1 text-sm font-semibold text-brand">{item.count}</span>
        </Link>)}
      </div>}
    </section>
    {managerRequestProps && <div className="mt-8"><ManagerRequests {...managerRequestProps} /></div>}
  </>;
}
