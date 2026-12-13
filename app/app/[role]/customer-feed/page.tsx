import { requireRole } from '@/lib/session';
import { admin } from '@/lib/supabase/admin';
import { PageHeader } from '@/components/ui/page-header';
import { CustomerFeedForm } from '@/components/customer-feed-form';
import { CustomerFeedStatus } from '@/components/customer-feed-status';

export const dynamic='force-dynamic';
export default async function CustomerFeed(){
 const s=await requireRole(['admin']);const db=admin();
 const [{data:branches},{data:items,error}]=await Promise.all([
  db.from('salon_branches').select('id,name').eq('salon_id',s.salonId).eq('active',true).order('name'),
  db.from('customer_feed_items').select('id,title,body,category,branch_id,active,starts_at,ends_at').eq('salon_id',s.salonId).order('created_at',{ascending:false}).limit(100)
 ]);
 return <>
  <PageHeader title="Customer engagement feed" description="Publish approved care tips, announcements, aftercare and offers to the customer home dashboard."/>
  <CustomerFeedForm branches={branches??[]}/>
  <section className="mt-8"><h2 className="label mb-3">Published content</h2>{error?<p className="card text-sm text-danger">Feed content could not be loaded.</p>:!items?.length?<p className="card text-sm text-muted">No feed items have been published.</p>:<div className="space-y-2">{items.map((x:any)=><article key={x.id} className="card flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs uppercase text-muted">{x.category} · {(branches??[]).find((b:any)=>b.id===x.branch_id)?.name??'All branches'}</p><p className="font-semibold">{x.title}</p><p className="mt-1 text-sm text-muted">{x.body}</p><p className="mt-1 text-xs text-muted">From {new Date(x.starts_at).toLocaleString('en-KE')} · {x.ends_at?'Expires '+new Date(x.ends_at).toLocaleString('en-KE'):'No expiry'}</p></div><CustomerFeedStatus id={x.id} active={x.active}/></article>)}</div>}</section>
 </>;
}
