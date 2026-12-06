import { admin } from '@/lib/supabase/admin';
import { ok, fail, dbFail } from '@/lib/api';
import { getSession } from '@/lib/session';
import { mediaUrl } from '@/lib/media';

// Active services plus stylists who have an active staff membership in this salon.
export async function GET(req: Request) {
  const session = await getSession();
  if (!session) return fail(401, 'unauthorized', 'Please sign in.');

  const branchId = new URL(req.url).searchParams.get('branch') ?? '';
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(branchId)) return fail(400, 'invalid_branch', 'Select a valid branch.');
  const db = admin();
  const { data: branch, error: branchError } = await db.from('salon_branches').select('id').eq('id', branchId).eq('salon_id', session.salonId).eq('active', true).maybeSingle();
  if (branchError) return dbFail(branchError);
  if (!branch) return fail(404, 'branch_not_found', 'That branch is unavailable.');
  const [{ data: services, error: servicesError }, { data: memberships, error: membershipsError }] = await Promise.all([
    db.from('salon_services')
      .select('id,name,description,duration_min,price,image_path')
      .eq('salon_id', session.salonId)
      .or(`branch_id.is.null,branch_id.eq.${branchId}`)
      .eq('active', true)
      .is('deleted_at', null)
      .order('price'),
    db.from('salon_memberships')
      .select('user_id')
      .eq('salon_id', session.salonId)
      .eq('role', 'staff')
      .eq('active', true)
  ]);

  if (servicesError) return dbFail(servicesError);
  if (membershipsError) return dbFail(membershipsError);
  const serviceIds=(services??[]).map((x:any)=>x.id);
  const {data:durationRows,error:durationError}=serviceIds.length?await db.from('appointments').select('service_id,service_started_at,service_ended_at').eq('salon_id',session.salonId).eq('branch_id',branchId).eq('status','completed').in('service_id',serviceIds).gte('starts_at',new Date(Date.now()-180*86400000).toISOString()).not('service_started_at','is',null).not('service_ended_at','is',null).limit(5000):{data:[] as any[],error:null};
  if(durationError)return dbFail(durationError);
  const durationByService=new Map<string,number[]>();
  for(const row of durationRows??[]){const mins=(new Date(row.service_ended_at).getTime()-new Date(row.service_started_at).getTime())/60000;if(Number.isFinite(mins)&&mins>0&&mins<=480){const list=durationByService.get(row.service_id)??[];list.push(mins);durationByService.set(row.service_id,list);}}
  const addDuration=(service:any)=>{const values=durationByService.get(service.id)??[];return {avg_duration_min:values.length?Math.round(values.reduce((a,b)=>a+b,0)/values.length):null,duration_sample_size:values.length};};

  const activeStaffUserIds = [...new Set((memberships ?? []).map((m: { user_id: string }) => m.user_id))];

  // A staff_profiles row can remain after a user's membership role changes.
  // Membership role + active status is authoritative for booking eligibility.
  if (activeStaffUserIds.length === 0) {
    return ok((services ?? []).map(({ image_path, ...s }: any) => ({
      ...s,
      ...addDuration(s),
      image: mediaUrl(image_path),
      staff: []
    })));
  }

  // 0008 adds tenant-composite foreign keys alongside the original single-column
  // foreign keys. Name the intended FK explicitly to avoid PostgREST ambiguity.
  const { data: links, error: linksError } = await db.from('staff_services')
    .select('service_id,staff_id,staff_profiles!staff_services_staff_tenant_fk!inner(active,photo_path,profiles(full_name))')
    .eq('salon_id', session.salonId)
    .in('staff_id', activeStaffUserIds)
    .eq('staff_profiles.salon_id', session.salonId)
    .eq('staff_profiles.branch_id', branchId)
    .eq('staff_profiles.active', true);

  if (linksError) return dbFail(linksError);

  const staffBy = new Map<string, { id: string; name: string | null; photo: string | null }[]>();
  for (const l of (links ?? []) as any[]) {
    const arr = staffBy.get(l.service_id) ?? [];
    arr.push({
      id: l.staff_id,
      name: l.staff_profiles?.profiles?.full_name ?? 'Stylist',
      photo: mediaUrl(l.staff_profiles?.photo_path)
    });
    staffBy.set(l.service_id, arr);
  }

  return ok((services ?? []).map(({ image_path, ...s }: any) => ({
    ...s,
    ...addDuration(s),
    image: mediaUrl(image_path),
    staff: staffBy.get(s.id) ?? []
  })));
}
