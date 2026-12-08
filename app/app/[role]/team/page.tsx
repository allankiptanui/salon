import { requireRole } from '@/lib/session';
import { admin } from '@/lib/supabase/admin';
import { mediaUrl } from '@/lib/media';
import { StaffEditor } from '@/components/staff-editor';
import { PageHeader } from '@/components/ui/page-header';
import { StaffAccessAction } from '@/components/staff-access-action';
import { StaffTransferRequestForm } from '@/components/staff-transfer-manager';

export const dynamic = 'force-dynamic';

export default async function Team({ searchParams }: { searchParams: Promise<{ branch?: string }> }) {
  const s = await requireRole(['manager', 'admin']);
  const sp = await searchParams;
  const branchId = sp.branch && s.branchIds.includes(sp.branch) ? sp.branch : s.branchId;
  const db = admin();
  const serviceScope = 'branch_id.is.null,branch_id.eq.' + branchId;
  const [{ data: staff, error: staffError }, { data: services, error: servicesError }, { data: hours, error: hoursError }, { data: branches }] = await Promise.all([
    db.from('staff_profiles').select('user_id,active,bio,photo_path,branch_id,profiles!staff_profiles_user_id_fkey(full_name,email)')
      .eq('salon_id', s.salonId).eq('branch_id', branchId),
    db.from('salon_services').select('id,name,duration_min').eq('salon_id', s.salonId).is('deleted_at', null)
      .or(serviceScope).order('name'),
    db.from('staff_hours').select('staff_id,weekday,start_time,end_time,branch_id')
      .eq('salon_id', s.salonId).eq('branch_id', branchId),
    db.from('salon_branches').select('id,name').eq('salon_id',s.salonId).in('id',s.branchIds).eq('active',true).order('name')
  ]);
  if (staffError || servicesError || hoursError) {
    console.error('[team] branch-scoped query failed:',staffError?.message,servicesError?.message,hoursError?.message);
    return <><PageHeader title="Team" /><p role="alert" className="card text-sm text-danger">Team data could not be loaded for this branch.</p></>;
  }
  const staffIds = (staff ?? []).map((st:any)=>st.user_id);
  const {data:transferBranches,error:transferBranchesError}=s.role==='manager'
    ? await db.from('salon_branches').select('id,name').eq('salon_id',s.salonId).eq('active',true).order('name')
    : {data:branches??[],error:null};
  if(transferBranchesError) console.error('[team] transfer destination lookup failed:',transferBranchesError.message);
  const [{ data: staffMemberships, error: membershipError }, { data: links, error: linksError }] = await Promise.all([
    staffIds.length ? db.from('salon_memberships').select('user_id,active')
      .eq('salon_id',s.salonId).eq('role','staff').in('user_id',staffIds)
      : Promise.resolve({data:[],error:null}),
    staffIds.length ? db.from('staff_services').select('staff_id,service_id')
      .eq('salon_id',s.salonId).in('staff_id',staffIds)
      : Promise.resolve({data:[],error:null})
  ]);
  if (membershipError || linksError) {
    console.error('[team] membership/link query failed:',membershipError?.message,linksError?.message);
    return <><PageHeader title="Team" /><p role="alert" className="card text-sm text-danger">Team assignments could not be loaded.</p></>;
  }
  const {data:serviceChanges,error:serviceChangesError}=await db.from('staff_service_changes').select('id,staff_id,service_id,change_type,reason,created_at,salon_services(name),profiles!staff_service_changes_changed_by_fkey(full_name)').eq('salon_id',s.salonId).eq('branch_id',branchId).order('created_at',{ascending:false}).limit(300);
  if(serviceChangesError)console.error('[team] service history query failed:',serviceChangesError.message);
  const {data:managerAssignments,error:managerAssignmentError}=await db.from('salon_branch_assignments').select('user_id').eq('salon_id',s.salonId).eq('branch_id',branchId).eq('active',true);
  const assignedManagerIds=[...new Set((managerAssignments??[]).map((x:any)=>x.user_id))];
  const {data:managerRows,error:managerRowsError}=assignedManagerIds.length?await db.from('salon_memberships').select('user_id,profiles!salon_memberships_user_id_fkey(full_name,email)').eq('salon_id',s.salonId).eq('role','manager').eq('active',true).in('user_id',assignedManagerIds):{data:[] as any[],error:null};
  if(managerAssignmentError||managerRowsError) console.error('[team] manager hierarchy query failed:',managerAssignmentError?.message,managerRowsError?.message);

  // Receptionist directory is branch-scoped and includes inactive assignments so
  // managers/admins can distinguish revoked access from a missing account.
  const {data:receptionistAssignments,error:receptionistAssignmentError}=await db.from('salon_branch_assignments')
    .select('user_id,assigned_by,active,created_at').eq('salon_id',s.salonId).eq('branch_id',branchId)
    .order('created_at',{ascending:false});
  const receptionistIds=[...new Set((receptionistAssignments??[]).map((x:any)=>x.user_id))];
  const [{data:receptionistMemberships,error:receptionistMembershipError},{data:receptionistProfiles,error:receptionistProfileError}]=await Promise.all([
    receptionistIds.length?db.from('salon_memberships').select('user_id,active,role').eq('salon_id',s.salonId).eq('role','receptionist').in('user_id',receptionistIds):Promise.resolve({data:[],error:null}),
    receptionistIds.length?db.from('profiles').select('id,full_name,email').in('id',receptionistIds):Promise.resolve({data:[],error:null})
  ]);
  const grantorIds=[...new Set((receptionistAssignments??[]).map((x:any)=>x.assigned_by).filter(Boolean))];
  const {data:grantorProfiles,error:grantorError}=grantorIds.length
    ?await db.from('profiles').select('id,full_name,email').in('id',grantorIds)
    :{data:[] as any[],error:null};
  if(receptionistAssignmentError||receptionistMembershipError||receptionistProfileError||grantorError)
    console.error('[team] receptionist directory lookup failed:',receptionistAssignmentError?.message,receptionistMembershipError?.message,receptionistProfileError?.message,grantorError?.message);
  const receptionistMembershipById=new Map((receptionistMemberships??[]).map((x:any)=>[x.user_id,x]));
  const receptionistProfileById=new Map((receptionistProfiles??[]).map((x:any)=>[x.id,x]));
  const grantorById=new Map((grantorProfiles??[]).map((x:any)=>[x.id,x]));
  const receptionistRows=(receptionistAssignments??[]).filter((x:any)=>receptionistMembershipById.has(x.user_id))
    .map((x:any)=>({ ...x, membership:receptionistMembershipById.get(x.user_id), profile:receptionistProfileById.get(x.user_id), grantor:grantorById.get(x.assigned_by) }));
  const membershipById = new Map((staffMemberships ?? []).map((m: any) => [m.user_id,m]));
  const teamMembers = (staff ?? []).filter((st: any) => membershipById.has(st.user_id));

  return <>
    <PageHeader title="Team" description="Select a branch to manage its stylists, services and weekly working hours." />
    {(branches ?? []).length > 1 && <form method="get" className="mb-5 flex flex-wrap items-end gap-2">
      <label className="text-sm">Branch<select name="branch" className="field mt-1" defaultValue={branchId}>
        {(branches ?? []).map((b:any)=><option key={b.id} value={b.id}>{b.name}</option>)}
      </select></label><button className="btn-ghost">Switch branch</button>
    </form>}
    {s.role==='admin'&&<section className="mb-8"><h2 className="label mb-3">Branch management hierarchy</h2>{!managerRows?.length?<p className="card text-sm text-muted">No branch manager is currently assigned. Assign a manager to establish branch accountability.</p>:<div className="grid gap-3 md:grid-cols-2">{managerRows.map((m:any)=><article key={m.user_id} className="card"><p className="font-semibold">{m.profiles?.full_name??m.profiles?.email??'Branch manager'}</p><p className="text-xs text-muted">Branch manager · {teamMembers.length} branch team members</p><ul className="mt-3 space-y-1 border-t border-line pt-3 text-sm">{teamMembers.map((member:any)=><li key={member.user_id} className="flex justify-between gap-2"><span>{member.profiles?.full_name??'Stylist'}</span><span className="text-xs text-muted">{member.active?'Active':'Inactive'}</span></li>)}</ul></article>)}</div>}</section>}
    <section className="card mb-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div><h2 className="font-semibold">Receptionist directory</h2><p className="mt-1 text-sm text-muted">Reception access assigned to this branch, including deactivated assignments and who granted access.</p></div>
        <span className="text-xs text-muted">{receptionistRows.filter((x:any)=>x.active&&x.membership?.active).length} active</span>
      </div>
      {(receptionistAssignmentError||receptionistMembershipError||receptionistProfileError||grantorError)
        ?<p role="alert" className="mt-3 text-sm text-danger">Receptionist access records could not be loaded. Refresh before making access decisions.</p>
        :!receptionistRows.length?<p className="mt-3 text-sm text-muted">No receptionist accounts have been assigned to this branch.</p>
        :<div className="mt-3 divide-y divide-line">{receptionistRows.map((x:any)=><div key={x.user_id} className="flex flex-wrap items-center justify-between gap-3 py-3">
          <div><p className="text-sm font-medium">{x.profile?.full_name??'Unnamed receptionist'}</p><p className="text-xs text-muted">{x.profile?.email??'No email on file'}</p>
            <p className="mt-1 text-xs text-muted">Access granted by {x.grantor?.full_name??x.grantor?.email??'Unknown'} · {x.created_at?new Date(x.created_at).toLocaleDateString('en-KE'):'Date unavailable'}</p></div>
          <span className={`rounded-full px-2 py-1 text-xs ${x.active&&x.membership?.active?'bg-ok/10 text-ok':'bg-danger/10 text-danger'}`}>{x.active&&x.membership?.active?'Active':'Inactive'}</span>
        </div>)}</div>}
      {s.role==='admin'&&<p className="mt-3 border-t border-line pt-3 text-xs text-muted">To grant, change or revoke receptionist access, use User access. Changes are recorded in the salon audit log.</p>}
    </section>
    {s.role==='manager'&&<section className="card mb-6"><h2 className="font-semibold">Cross-branch workforce coordination</h2><p className="mb-4 mt-1 text-sm text-muted">Request a permanent stylist transfer to another active branch. Admin approval is required before any branch assignment changes.</p><StaffTransferRequestForm staff={teamMembers.filter((st:any)=>st.active&&(membershipById.get(st.user_id) as any)?.active).map((st:any)=>({user_id:st.user_id,name:st.profiles?.full_name??'Stylist'}))} branches={(transferBranches??[]).map((b:any)=>({id:b.id,name:b.name}))} sourceBranchId={branchId}/></section>}
    {!teamMembers.length ? <p className="card text-sm text-muted">No stylists are assigned to this branch.</p> : (
      <div className="space-y-4">
        {teamMembers.map((st: any) => (
          <div key={st.user_id} className="space-y-3">
          {s.role === 'manager' && <StaffAccessAction id={st.user_id} name={st.profiles?.full_name ?? 'Stylist'} active={!!(membershipById.get(st.user_id) as any)?.active} />}
          {(membershipById.get(st.user_id) as any)?.active && <StaffEditor key={st.user_id} id={st.user_id} name={st.profiles?.full_name ?? 'Stylist'} email={st.profiles?.email ?? null}
            active={st.active} bio={st.bio ?? ''} photoUrl={mediaUrl(st.photo_path)} services={services ?? []}
            selected={(links ?? []).filter((l: any) => l.staff_id === st.user_id).map((l: any) => l.service_id)}
            hours={(hours ?? []).filter((h: any) => h.staff_id === st.user_id).map((h: any) => ({ weekday: h.weekday, start: h.start_time.slice(0, 5), end: h.end_time.slice(0, 5) }))} />}
          <div className="card !py-3"><p className="label">Currently authorised services</p><div className="mt-2 flex flex-wrap gap-2">{(links??[]).filter((l:any)=>l.staff_id===st.user_id).map((l:any)=>{const service=(services??[]).find((x:any)=>x.id===l.service_id);return service?<span key={l.service_id} className="rounded-full border border-fg/15 px-3 py-1 text-xs">{service.name} · {service.duration_min} min</span>:null;})}{!(links??[]).some((l:any)=>l.staff_id===st.user_id)&&<span className="text-xs text-muted">No active services assigned.</span>}</div></div>
          <details className="card !py-3"><summary className="cursor-pointer text-sm font-medium">Service assignment history ({(serviceChanges??[]).filter((x:any)=>x.staff_id===st.user_id).length})</summary>
            <ul className="mt-3 space-y-2">{(serviceChanges??[]).filter((x:any)=>x.staff_id===st.user_id).map((x:any)=><li key={x.id} className="border-t border-line pt-2"><p className="text-sm">{x.salon_services?.name??'Service'} · {x.change_type==='assigned'?'Assigned':'Revoked'}</p><p className="text-xs text-muted">{x.reason} · {x.profiles?.full_name??'Manager/admin'} · {new Date(x.created_at).toLocaleString('en-KE')}</p></li>)}
            {!serviceChanges?.some((x:any)=>x.staff_id===st.user_id)&&<li className="text-xs text-muted">No service changes recorded.</li>}</ul>
          </details>
          </div>
        ))}
      </div>
    )}
  </>;
}
