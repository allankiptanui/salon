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
  const [phone,setPhone]=useState('+254');
  const [pendingPhone,setPendingPhone]=useState('');
  const [otp,setOtp]=useState('');
  const [phoneBusy,setPhoneBusy]=useState(false);

  async function sendPhoneCode(){
    if(phoneBusy)return;
    const normalized=phone.trim();
    if(!/^\+[1-9]\d{7,14}$/.test(normalized)){setError('Enter a phone number in international format, for example +2547XXXXXXXX.');return;}
    setPhoneBusy(true);setError('');setNotice('');
    try{
      const db=createClient();
      const {error:authError}=await db.auth.updateUser({phone:normalized});
      if(authError)throw new Error(authError.message.includes('phone_provider_disabled')
        ?'Phone verification is not enabled for this Supabase project yet.'
        :'Supabase Auth could not send the verification code. Check the phone provider and try again.');
      setPendingPhone(normalized);setOtp('');
      setNotice('A verification code was requested. Enter the code sent to your phone.');
    }catch(e){setError(e instanceof Error?e.message:'Phone verification could not start.');}
    finally{setPhoneBusy(false);}
  }

  async function verifyPhoneCode(){
    if(phoneBusy||!pendingPhone)return;
    if(!/^\d{6}$/.test(otp.trim())){setError('Enter the six-digit verification code.');return;}
    setPhoneBusy(true);setError('');setNotice('');
    try{
      const db=createClient();
      const {error:verifyError}=await db.auth.verifyOtp({phone:pendingPhone,token:otp.trim(),type:'phone_change'});
      if(verifyError)throw new Error('The verification code was not accepted. Request a new code and try again.');
      const {data,error:preferenceError}=await db.rpc('get_my_independent_notification_preferences');
      if(preferenceError||!data)throw new Error('Phone verified, but notification preferences could not be refreshed. Reload this page.');
      setValue(data as Preferences);setPendingPhone('');setOtp('');
      setNotice('Phone number verified. You can now opt in to SMS or WhatsApp booking updates.');
    }catch(e){setError(e instanceof Error?e.message:'Phone verification failed.');}
    finally{setPhoneBusy(false);}
  }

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
    <div className="mt-5 rounded-xl border border-line p-4">
      <h3 className="font-semibold">Verify your phone</h3>
      <p className="mt-1 text-sm text-muted">{value.phone_verified?'Verified phone: '+(value.phone_masked??'ending digits hidden'):'Phone verification is required before SMS or WhatsApp can be enabled. Supabase Auth phone confirmations and an SMS provider must be configured by the project administrator.'}</p>
      <div className="mt-3 flex flex-wrap gap-2"><input className="input min-w-0 flex-1" type="tel" value={phone} onChange={e=>setPhone(e.target.value)} placeholder="+2547XXXXXXXX" autoComplete="tel"/><button type="button" className="btn-ghost" onClick={sendPhoneCode} disabled={phoneBusy}>{phoneBusy?'Please wait…':'Send code'}</button></div>
      {pendingPhone&&<div className="mt-3 flex flex-wrap gap-2"><input className="input w-36" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={otp} onChange={e=>setOtp(e.target.value.replace(/\D/g,'').slice(0,6))} placeholder="6-digit code"/><button type="button" className="btn" onClick={verifyPhoneCode} disabled={phoneBusy||otp.length!==6}>Verify phone</button></div>}
    </div>
    <div className="mt-5 space-y-4">
      <label className="flex items-start gap-3"><input type="checkbox" checked={value.email_enabled} onChange={e=>setValue(v=>({...v,email_enabled:e.target.checked}))} className="mt-1"/><span><span className="flex items-center gap-2 font-medium"><Mail size={16}/>Email</span><span className="text-sm text-muted">Booking requests, confirmations, cancellations and service status updates.</span></span></label>
      <label className={`flex items-start gap-3 ${value.phone_verified?'':'opacity-70'}`}><input type="checkbox" checked={value.sms_enabled} disabled={!value.phone_verified} onChange={e=>setValue(v=>({...v,sms_enabled:e.target.checked}))} className="mt-1"/><span><span className="flex items-center gap-2 font-medium"><MessageSquare size={16}/>SMS</span><span className="text-sm text-muted">{value.phone_verified?'Verified phone '+(value.phone_masked??''):'Verify a phone number with Supabase Auth before enabling SMS.'}</span></span></label>
      <label className={`flex items-start gap-3 ${value.phone_verified?'':'opacity-70'}`}><input type="checkbox" checked={value.whatsapp_enabled} disabled={!value.phone_verified} onChange={e=>setValue(v=>({...v,whatsapp_enabled:e.target.checked}))} className="mt-1"/><span><span className="flex items-center gap-2 font-medium"><Smartphone size={16}/>WhatsApp</span><span className="text-sm text-muted">{value.phone_verified?'Requires an approved WhatsApp sender and template.':'Verify a phone number with Supabase Auth before enabling WhatsApp.'}</span></span></label>
    </div>
    <button type="button" className="btn mt-5" disabled={busy} onClick={save}>{busy?<><Loader2 size={15} className="mr-2 animate-spin"/>Saving…</>:'Save preferences'}</button>
  </section>;
}
