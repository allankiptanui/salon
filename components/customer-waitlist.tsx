'use client';
import { useCallback,useEffect,useMemo,useState } from 'react';
import { useRouter } from 'next/navigation';
import { fmtTime } from '@/lib/salon/dates';
import { useToast } from '@/components/ui/toast';

type Branch={id:string;name:string};type Service={id:string;name:string;branch_id:string|null};type Stylist={id:string;name:string;branch_id:string};type Link={staff_id:string;service_id:string};
export function CustomerWaitlist({branches,services,stylists,links}:{branches:Branch[];services:Service[];stylists:Stylist[];links:Link[]}){
 const [branch,setBranch]=useState(branches[0]?.id??'');const [service,setService]=useState('');const [staff,setStaff]=useState('');const [date,setDate]=useState('');const [time,setTime]=useState('any');const [note,setNote]=useState('');
 const [items,setItems]=useState<any[]>([]);const [busy,setBusy]=useState(false);const [loading,setLoading]=useState(true);
 const router=useRouter();const {toast}=useToast();
 const serviceOptions=useMemo(()=>services.filter(x=>!x.branch_id||x.branch_id===branch),[services,branch]);
 const staffOptions=useMemo(()=>stylists.filter(x=>x.branch_id===branch&&links.some(l=>l.staff_id===x.id&&l.service_id===service)),[stylists,links,branch,service]);
 const load=useCallback(async()=>{try{const r=await fetch('/api/v1/salon/customer/waitlist',{cache:'no-store'});const j=await r.json().catch(()=>({}));if(!r.ok){toast(j.error?.message??'Could not load waitlist requests.','error');return;}setItems(j.data??[]);}catch{toast('Network error. Waitlist requests could not be loaded.','error');}finally{setLoading(false);}},[toast]);
 useEffect(()=>{void load();},[load]);
 async function join(){
  if(busy||!branch||!service)return;setBusy(true);
  try{const r=await fetch('/api/v1/salon/customer/waitlist',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({branchId:branch,serviceId:service,preferredStaffId:staff||undefined,desiredDate:date||undefined,timePreference:time,note:note.trim()})});
  const j=await r.json().catch(()=>({}));if(!r.ok){toast(j.error?.message??'Could not join the waitlist.','error');return;}
  toast('You joined the waitlist. We will notify you when a matching slot opens.');setService('');setStaff('');setDate('');setNote('');await load();router.refresh();
  }catch{toast('Network error. Your waitlist request was not submitted.','error');}finally{setBusy(false);}
 }
 async function cancel(id:string){if(busy)return;setBusy(true);try{const r=await fetch('/api/v1/salon/customer/waitlist',{method:'DELETE',headers:{'Content-Type':'application/json'},body:JSON.stringify({id})});const j=await r.json().catch(()=>({}));if(!r.ok){toast(j.error?.message??'Could not cancel request.','error');return;}toast('Waitlist request cancelled.');await load();}catch{toast('Network error. The waitlist request was not cancelled.','error');}finally{setBusy(false);}}
 async function accept(id:string){
  if(busy)return;setBusy(true);try{const r=await fetch('/api/v1/salon/customer/waitlist/'+id+'/accept',{method:'POST'});const j=await r.json().catch(()=>({}));
  if(!r.ok){toast(j.error?.message??'That offer is no longer available.','error');await load();return;}
  toast('Booking created. Complete the deposit step to secure it.');router.push('/app/customer/appointments');router.refresh();
  }catch{toast('Network error. The offer could not be accepted. Please check your appointments before retrying.','error');}finally{setBusy(false);}
 }
 return <div className="space-y-6">
  <section className="card space-y-3"><h2 className="font-semibold">Join the last-minute opening list</h2><p className="text-sm text-muted">Tell us which service and branch suit you. An offered slot is not reserved until you accept and complete the normal booking/deposit steps.</p>
   <div className="grid gap-3 sm:grid-cols-2">
    <label className="text-sm">Branch<select className="field mt-1" value={branch} onChange={e=>{setBranch(e.target.value);setService('');setStaff('')}}>{branches.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
    <label className="text-sm">Service<select className="field mt-1" value={service} onChange={e=>{setService(e.target.value);setStaff('')}}><option value="">Choose service</option>{serviceOptions.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
    <label className="text-sm">Preferred stylist (optional)<select className="field mt-1" value={staff} onChange={e=>setStaff(e.target.value)}><option value="">Any qualified stylist</option>{staffOptions.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
    <label className="text-sm">Preferred date (optional)<input className="field mt-1" type="date" min={new Date().toLocaleDateString('en-CA')} value={date} onChange={e=>setDate(e.target.value)}/></label>
    <label className="text-sm">Time of day<select className="field mt-1" value={time} onChange={e=>setTime(e.target.value)}><option value="any">Any time</option><option value="morning">Morning</option><option value="afternoon">Afternoon</option><option value="evening">Evening</option></select></label>
    <label className="text-sm">Additional note<input className="field mt-1" value={note} onChange={e=>setNote(e.target.value)} maxLength={500} placeholder="Optional preference"/></label>
   </div>
   <button type="button" className="btn" disabled={busy||!branch||!service} onClick={join}>{busy?'Saving…':'Join waitlist'}</button>
  </section>
  <section><h2 className="label mb-3">Your waitlist requests</h2>{loading?<p className="text-sm text-muted">Loading…</p>:!items.length?<p className="card text-sm text-muted">You have no active waitlist requests.</p>:<div className="space-y-2">{items.map(x=><article key={x.id} className="card flex flex-wrap items-start justify-between gap-3"><div><p className="font-semibold">{x.salon_services?.name??'Service'} · {x.salon_branches?.name??'Branch'}</p><p className="text-xs text-muted">{x.status.replaceAll('_',' ')} · {x.desired_date??'Flexible date'} · {x.time_preference}</p>{x.status==='offered'&&<p className="mt-1 text-sm">Offered {new Date(x.offered_start).toLocaleString('en-KE')} · expires {new Date(x.offer_expires_at).toLocaleTimeString('en-KE')}</p>}</div><div className="flex gap-2">{x.status==='offered'&&<button type="button" className="btn-ghost btn-sm" disabled={busy} onClick={()=>accept(x.id)}>Accept offer</button>}{['waiting','offered'].includes(x.status)&&<button type="button" className="btn-ghost btn-sm" disabled={busy} onClick={()=>cancel(x.id)}>Cancel</button>}</div></article>)}</div>}</section>
 </div>;
}
