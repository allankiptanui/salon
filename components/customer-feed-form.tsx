'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useToast } from '@/components/ui/toast';

export function CustomerFeedForm({branches}:{branches:{id:string;name:string}[]}){
 const [branchId,setBranch]=useState('');const [title,setTitle]=useState('');const [body,setBody]=useState('');
 const [category,setCategory]=useState('tip');const [endsAt,setEndsAt]=useState('');const [busy,setBusy]=useState(false);
 const router=useRouter();const {toast}=useToast();
 async function save(){
  setBusy(true);
  const r=await fetch('/api/v1/admin/customer-feed',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({branchId:branchId||null,title,body,category,endsAt:endsAt?new Date(endsAt).toISOString():null})});
  const j=await r.json().catch(()=>({}));setBusy(false);
  if(!r.ok){toast(j.error?.message??'Could not publish update.','error');return;}
  toast('Customer update published.');setTitle('');setBody('');router.refresh();
 }
 return <section className="card space-y-3">
  <h2 className="font-semibold">Publish customer feed update</h2>
  <div className="grid gap-3 sm:grid-cols-2">
   <label className="text-sm">Audience branch<select className="field mt-1" value={branchId} onChange={e=>setBranch(e.target.value)}><option value="">All branches</option>{branches.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
   <label className="text-sm">Category<select className="field mt-1" value={category} onChange={e=>setCategory(e.target.value)}><option value="tip">Care tip</option><option value="offer">Offer</option><option value="announcement">Announcement</option><option value="recommendation">Recommendation</option><option value="loyalty">Loyalty</option><option value="aftercare">Aftercare</option></select></label>
  </div>
  <label className="block text-sm">Title<input className="field mt-1" value={title} onChange={e=>setTitle(e.target.value)} maxLength={100}/></label>
  <label className="block text-sm">Message<textarea className="field mt-1 !min-h-24" value={body} onChange={e=>setBody(e.target.value)} maxLength={1000}/></label>
  <label className="block text-sm">Expires (optional)<input className="field mt-1" type="datetime-local" value={endsAt} onChange={e=>setEndsAt(e.target.value)}/></label>
  <p className="text-xs text-muted">Announcements also create in-app notifications. Promotional offers remain in the feed and do not trigger bulk notifications.</p>
  <button className="btn" type="button" disabled={busy||title.trim().length<3||body.trim().length<8} onClick={save}>{busy?'Publishing…':'Publish update'}</button>
 </section>;
}
