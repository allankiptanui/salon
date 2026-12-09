import { requireRole } from '@/lib/session';
import { admin } from '@/lib/supabase/admin';
import { PageHeader } from '@/components/ui/page-header';
import { WorkforceScheduleManager } from '@/components/workforce-schedule-manager';
import Link from 'next/link';

export const dynamic = 'force-dynamic';

export default async function WorkforceSchedules() {
  const s = await requireRole(['admin']);
  const db = admin();
  const [{ data: branches, error: branchError }, { data: memberships, error: membershipError }] = await Promise.all([
    db.from('salon_branches').select('id,name').eq('salon_id', s.salonId).eq('active', true).order('name'),
    db.from('salon_memberships').select('user_id,role').eq('salon_id', s.salonId).eq('active', true).in('role', ['manager','receptionist'])
  ]);
  const memberIds = (memberships ?? []).map((m: any) => m.user_id);
  const [{ data: assignments, error: assignmentError }, { data: profiles, error: profileError }, { data: schedules, error: scheduleError }] = await Promise.all([
    memberIds.length ? db.from('salon_branch_assignments').select('user_id,branch_id').eq('salon_id', s.salonId).eq('active', true).in('user_id', memberIds) : Promise.resolve({ data: [], error: null }),
    memberIds.length ? db.from('profiles').select('id,full_name,email').in('id', memberIds) : Promise.resolve({ data: [], error: null }),
    db.from('workforce_schedules').select('id,user_id,branch_id,weekday,start_time,end_time').eq('salon_id', s.salonId).order('weekday').order('start_time')
  ]);
  const errors = [branchError,membershipError,assignmentError,profileError,scheduleError].filter(Boolean);
  if (errors.length) {
    console.error('[workforce-schedules] load failed:', errors.map((e:any)=>e.message));
    return <><PageHeader title="Workforce schedules" /><p role="alert" className="card text-sm text-danger">Schedule data could not be loaded. Refresh before making changes.</p></>;
  }
  const roleById = new Map((memberships ?? []).map((m:any)=>[m.user_id,m.role]));
  const profileById = new Map((profiles ?? []).map((p:any)=>[p.id,p]));
  const branchIdsByUser = new Map<string,string[]>();
  for (const a of assignments ?? []) branchIdsByUser.set(a.user_id,[...(branchIdsByUser.get(a.user_id)??[]),a.branch_id]);
  const people = memberIds.filter(id=>(branchIdsByUser.get(id)??[]).length>0).map(id=>{
    const profile:any=profileById.get(id);
    return { id, role: roleById.get(id) as 'manager'|'receptionist',
      label: profile?.full_name || profile?.email || 'Unnamed team member',
      branchIds: branchIdsByUser.get(id)??[] };
  });
  return <>
    <PageHeader title="Workforce schedules" description="Assign recurring branch shifts to managers and receptionists. The scheduled branch determines where they clock in." />
    <p className="mb-4 text-sm text-muted"><Link className="text-brand underline underline-offset-2" href="/app/admin/workforce">Return to Workforce</Link></p>
    <WorkforceScheduleManager people={people} branches={(branches??[]).map((b:any)=>({id:b.id,name:b.name}))}
      schedules={(schedules??[]).map((x:any)=>({...x,start_time:String(x.start_time),end_time:String(x.end_time)}))}/>
  </>;
}
