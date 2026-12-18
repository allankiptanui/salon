'use client';

import { useState } from 'react';
import { Bell, Loader2, Mail, MessageSquare, Smartphone } from 'lucide-react';
import { createClient } from '@/lib/supabase/browser';

type Preferences={email_enabled:boolean;sms_enabled:boolean;whatsapp_enabled:boolean;phone_verified:boolean;phone_masked:string|null};

export function IndependentNotificationPreferences({initial}:{initial:Preferences}){
  const [value,setValue]=useState(initial);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');

  async function save(){
    if(busy)return;
    setBusy(true);setError('');setNotice('');
    try{
      const db=createClient();
      const {data,error:rpcError}=await db.rpc('save_my_independent_notification_preferences',{
        p_email_enabled:value.email_enabled,
        p_sms_enabled:value.sms_enabled,
        p_whatsapp_enabled:value.whatsapp_enabled
      });
      if(rpcError)throw new Error(rpcError.message.includes('verified_phone_required')
        ?'Verify a phone number with Supabase Auth before enabling SMS or WhatsApp.'
        :'Notification preferences could not be saved. Refresh and try again.');
      setValue(data as Preferences);
      setNotice('Notification preferences saved.');
    }catch(e){setError(e instanceof Error?e.message:'Could not save preferences.');}
    finally{setBusy(false);}
  }

  return <section className="card">
    <div className="flex items-start gap-3"><Bell className="mt-1 text-muted"/><div><h2 className="text-lg font-semibold">Independent booking notifications</h2><p className="mt-1 text-sm text-muted">Choose how Lilland sends transactional updates about independent marketplace bookings. Marketing messages are not included.</p></div></div>
    {error&&<p role="alert" className="mt-4 rounded-xl border border-danger/30 bg-danger/5 p-3 text-sm text-danger">{error}</p>}
    {notice&&<p role="status" className="mt-4 rounded-xl border border-line bg-champagne/40 p-3 text-sm">{notice}</p>}
    <div className="mt-5 space-y-4">
      <label className="flex items-start gap-3"><input type="checkbox" checked={value.email_enabled} onChange={e=>setValue(v=>({...v,email_enabled:e.target.checked}))} className="mt-1"/><span><span className="flex items-center gap-2 font-medium"><Mail size={16}/>Email</span><span className="text-sm text-muted">Booking requests, confirmations, cancellations and service status updates.</span></span></label>
      <label className="flex items-start gap-3 opacity-70"><input type="checkbox" checked={value.sms_enabled} disabled={!value.phone_verified} onChange={e=>setValue(v=>({...v,sms_enabled:e.target.checked}))} className="mt-1"/><span><span className="flex items-center gap-2 font-medium"><MessageSquare size={16}/>SMS</span><span className="text-sm text-muted">{value.phone_verified?'Verified phone '+(value.phone_masked??''):'Verify a phone number with Supabase Auth before enabling SMS.'}</span></span></label>
      <label className="flex items-start gap-3 opacity-70"><input type="checkbox" checked={value.whatsapp_enabled} disabled={!value.phone_verified} onChange={e=>setValue(v=>({...v,whatsapp_enabled:e.target.checked}))} className="mt-1"/><span><span className="flex items-center gap-2 font-medium"><Smartphone size={16}/>WhatsApp</span><span className="text-sm text-muted">{value.phone_verified?'Requires an approved WhatsApp sender and template.':'Verify a phone number with Supabase Auth before enabling WhatsApp.'}</span></span></label>
    </div>
    <button type="button" className="btn mt-5" disabled={busy} onClick={save}>{busy?<><Loader2 size={15} className="mr-2 animate-spin"/>Saving…</>:'Save preferences'}</button>
  </section>;
}
