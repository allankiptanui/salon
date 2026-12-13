'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { FilePenLine, Save, ShieldCheck } from 'lucide-react';
import { useToast } from '@/components/ui/toast';

const keys=[['booking','Booking terms & conditions'],['deposits','Deposits and priority'],['cancellations_refunds','Cancellations and refunds'],['no_show','No-show policy'],['privacy_notice','Privacy notice'],['data_retention','Data retention'],['customer_communications','Customer communications'],['marketing_consent','Marketing consent'],['cookie_notice','Cookie and analytics notice'],['incident_response','Data incident and breach response'],['tips','Tips policy'],['staff_hours_overtime','Staff hours and overtime'],['commissions','Commission policy'],['complaints','Complaints and service recovery'],['promotions_referrals','Promotions and referrals']];
export function PolicyEditor(){
 const [key,setKey]=useState('booking');const [title,setTitle]=useState('');const [content,setContent]=useState('');const [busy,setBusy]=useState(false);
 const router=useRouter();const {toast}=useToast();
 async function save(){
  setBusy(true);
  try{
   const response=await fetch('/api/v1/admin/policies',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({policyKey:key,title,content,publish:false})});
   const json=await response.json().catch(()=>({}));
   if(!response.ok){toast(json.error?.message??'Could not save policy.','error');return;}
   toast('Draft saved. It has not been published.');setTitle('');setContent('');router.refresh();
  }catch{toast('Could not save policy. Please check your connection.','error');}
  finally{setBusy(false);}
 }
 return <section className="overflow-hidden rounded-2xl border border-line bg-card">
  <div className="border-b border-line bg-champagne/25 p-4 sm:p-5"><div className="flex items-start gap-3"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-card text-brand"><FilePenLine size={19}/></span><div><h3 className="text-sm font-semibold">Create a policy draft</h3><p className="mt-1 text-xs leading-5 text-muted">Add a new version for review. This form can only save drafts; publication is a separate owner-approved step.</p></div></div></div>
  <div className="grid gap-4 p-4 sm:p-5">
   <div className="grid gap-4 sm:grid-cols-2">
    <label className="block text-sm font-medium">Policy area<select className="field mt-1.5" value={key} onChange={e=>setKey(e.target.value)}>{keys.map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
    <label className="block text-sm font-medium">Policy title<input className="field mt-1.5" value={title} onChange={e=>setTitle(e.target.value)} maxLength={120} placeholder="Enter a clear policy title"/></label>
   </div>
   <label className="block text-sm font-medium">Policy text<textarea className="field mt-1.5 !min-h-56 py-3 leading-6" value={content} onChange={e=>setContent(e.target.value)} maxLength={20000} placeholder="Write the complete policy. Include scope, clear rules, customer or staff responsibilities, exceptions and contact details. Avoid unverified legal or business details."/></label>
   <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4"><p className="flex max-w-xl items-start gap-2 text-xs leading-5 text-muted"><ShieldCheck size={15} className="mt-0.5 shrink-0 text-brand"/>Drafts do not change the live booking flow. Have privacy, consumer and employment wording reviewed before publication.</p><button type="button" className="btn" disabled={busy||title.trim().length<3||content.trim().length<20} onClick={save}><Save size={16}/>{busy?'Saving draft…':'Save draft'}</button></div>
  </div>
 </section>;
}
