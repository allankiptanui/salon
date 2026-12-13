'use client';
import {useEffect,useState} from 'react';
import {useToast} from '@/components/ui/toast';

type Channel='email'|'sms'|'whatsapp';
type Preference={channel:Channel;transactional_opt_in:boolean;marketing_opt_in:boolean};
const channels:{id:Channel;label:string;description:string}[]=[
 {id:'email',label:'Email',description:'Receipts and appointment updates'},
 {id:'sms',label:'SMS',description:'Short appointment and account notices'},
 {id:'whatsapp',label:'WhatsApp',description:'Appointment updates through WhatsApp'}
];
export function NotificationPreferences(){
 const [rows,setRows]=useState<Preference[]>([]);
 const [loading,setLoading]=useState(true);
 const [busy,setBusy]=useState<Channel|null>(null);
 const {toast}=useToast();
 useEffect(()=>{fetch('/api/v1/notifications/preferences').then(r=>r.json()).then(j=>setRows(Array.isArray(j.data)?j.data:[])).catch(()=>toast('Could not load channel preferences.','error')).finally(()=>setLoading(false));},[toast]);
 async function save(channel:Channel,transactional:boolean,marketing:boolean){
  setBusy(channel);
  const r=await fetch('/api/v1/notifications/preferences',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({channel,transactionalOptIn:transactional,marketingOptIn:marketing})});
  const j=await r.json().catch(()=>({}));
  if(!r.ok){toast(j.error?.message??'Could not save preferences.','error');setBusy(null);return;}
  setRows(old=>[...old.filter(x=>x.channel!==channel),{channel,transactional_opt_in:transactional,marketing_opt_in:marketing}]);
  toast('Notification preferences saved.');setBusy(null);
 }
 return <section className="card mt-6">
  <h2 className="font-semibold">External notification preferences</h2>
  <p className="mt-1 text-sm text-muted">In-app notices remain available. External email, SMS and WhatsApp messages are sent only where you opt in. Marketing messages require a separate choice.</p>
  {loading?<p className="mt-3 text-sm text-muted">Loading preferences…</p>:<div className="mt-3 divide-y divide-line">
   {channels.map(ch=>{const p=rows.find(x=>x.channel===ch.id);const tx=p?.transactional_opt_in??false;const mk=p?.marketing_opt_in??false;return <div key={ch.id} className="py-3">
    <p className="font-medium">{ch.label}</p><p className="text-xs text-muted">{ch.description}</p>
    <div className="mt-2 flex flex-wrap gap-4 text-sm">
     <label className="flex items-center gap-2"><input type="checkbox" checked={tx} disabled={busy===ch.id} onChange={e=>save(ch.id,e.target.checked,mk)}/>Transactional updates</label>
     <label className="flex items-center gap-2"><input type="checkbox" checked={mk} disabled={busy===ch.id} onChange={e=>save(ch.id,tx,e.target.checked)}/>Optional marketing</label>
    </div>
   </div>})}
  </div>}
 </section>;
}
