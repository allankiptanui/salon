import { requireRole } from '@/lib/session';
import { admin } from '@/lib/supabase/admin';
import { PageHeader } from '@/components/ui/page-header';
import { ApprovalsManager } from '@/components/approvals-manager';

export const dynamic='force-dynamic';
export default async function ApprovalsPage(){
 const s=await requireRole(['admin']);
 const db=admin();
 let q=db.from('admin_approval_requests').select('id,action_type,target_type,requested_by,status,reason,payload,decision_note,created_at')
  .eq('salon_id',s.salonId);
 if(s.authority!=='owner')q=q.eq('requested_by',s.userId);
 const {data,error}=await q.order('created_at',{ascending:false}).limit(200);
 if(error){console.error('[approvals]',error.message);return <><PageHeader title="Approvals"/><p role="alert" className="card text-sm text-danger">Approval requests could not be loaded.</p></>;}
 const ids=[...new Set((data??[]).map((x:any)=>x.requested_by))];
 const {data:people}=ids.length?await db.from('profiles').select('id,full_name,email').in('id',ids):{data:[] as any[]};
 const names=new Map((people??[]).map((p:any)=>[p.id,p.full_name||p.email]));
 const rows=(data??[]).map((x:any)=>({...x,requester_name:names.get(x.requested_by)||'Admin'}));
 return <><PageHeader title={s.authority==='owner'?'Owner approvals':'My approval requests'} description={s.authority==='owner'?'Review and decide high-risk actions submitted by salon admins.':'Track sensitive changes awaiting owner approval.'}/><div className="mt-6"><ApprovalsManager approvals={rows} canDecide={s.authority==='owner'}/></div></>;
}
