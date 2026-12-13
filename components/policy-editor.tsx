'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useToast } from '@/components/ui/toast';

const keys=[['booking','Booking terms & conditions'],['deposits','Deposits and priority'],['cancellations_refunds','Cancellations and refunds'],['no_show','No-show policy'],['privacy_notice','Privacy notice'],['data_retention','Data retention'],['customer_communications','Customer communications'],['marketing_consent','Marketing consent'],['cookie_notice','Cookie and analytics notice'],['incident_response','Data incident and breach response'],['tips','Tips policy'],['staff_hours_overtime','Staff hours and overtime'],['commissions','Commission policy'],['complaints','Complaints and service recovery'],['promotions_referrals','Promotions and referrals']];
export function PolicyEditor(){
 const [key,setKey]=useState('booking');const [title,setTitle]=useState('');const [content,setContent]=useState('');const [publish,setPublish]=useState(false);const [busy,setBusy]=useState(false);
 const router=useRouter();const {toast}=useToast();
 async function save(){
  setBusy(true);const r=await fetch('/api/v1/admin/policies',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({policyKey:key,title,content,publish})});
  const j=await r.json().catch(()=>({}));setBusy(false);
  if(!r.ok){toast(j.error?.message??'Could not save policy.','error');return;}
  toast(publish?'Policy published and customers notified.':'Draft saved.');setTitle('');setContent('');setPublish(false);router.refresh();
 }
 return <section className="card space-y-3">
  <h2 className="font-semibold">Create policy version</h2>
  <label className="block text-sm">Policy area<select className="field mt-1" value={key} onChange={e=>setKey(e.target.value)}>{keys.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
  <label className="block text-sm">Title<input className="field mt-1" value={title} onChange={e=>setTitle(e.target.value)} maxLength={120}/></label>
  <label className="block text-sm">Policy text<textarea className="field mt-1 !min-h-48" value={content} onChange={e=>setContent(e.target.value)} maxLength={20000} placeholder="Enter the salon's approved policy text. Include clear terms, effective dates and contact details."/></label>
  <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={publish} onChange={e=>setPublish(e.target.checked)} className="mt-1"/> Publish immediately and notify customers</label>
  <p className="text-xs text-muted">Use a qualified Kenyan legal or tax professional to review privacy, consumer, employment and tax wording before publication. Publishing a policy creates a new version and retires the previous published version in that category.</p>
  <button type="button" className="btn" disabled={busy||title.trim().length<3||content.trim().length<20} onClick={save}>{busy?'Saving…':publish?'Publish policy':'Save draft'}</button>
 </section>;
}
