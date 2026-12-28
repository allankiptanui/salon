'use client';
import { useEffect,useState } from 'react';
import Link from 'next/link';
import { useToast } from '@/components/ui/toast';

type Data={code:string;balance:number;lifetime:number;tier:string;transactions:{points:number;description:string;created_at:string}[];referrals:{status:string}[]};
export function LoyaltySummary(){
 const [data,setData]=useState<Data|null>(null);const [code,setCode]=useState('');const [busy,setBusy]=useState(false);const {toast}=useToast();
 async function load(){const r=await fetch('/api/v1/salon/customer/loyalty');const j=await r.json().catch(()=>({}));if(r.ok)setData(j.data);}
 useEffect(()=>{void load();},[]);
 async function claim(){setBusy(true);const r=await fetch('/api/v1/salon/customer/referrals/claim',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code})});const j=await r.json().catch(()=>({}));setBusy(false);if(!r.ok){toast(j.error?.message??'Referral code could not be claimed.','error');return;}toast('Referral code registered. Rewards follow after a qualifying completed booking.');setCode('');void load();}
 async function copy(){if(!data?.code)return;try{await navigator.clipboard.writeText(data.code);toast('Referral code copied.');}catch{toast('Could not copy the code.','error');}}
 if(!data)return <section className="card mt-8"><p className="text-sm text-muted">Loading your rewards…</p></section>;
 return <section className="card mt-8 space-y-4">
  <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="label">Your rewards</p><p className="mt-1 text-2xl font-semibold">{data.balance} points</p><p className="text-xs text-muted">{data.lifetime} lifetime points · {data.tier} tier</p></div><div className="rounded-xl bg-champagne/60 p-3"><p className="text-xs text-muted">Your referral code</p><p className="font-mono font-semibold">{data.code}</p><button type="button" className="btn-ghost btn-sm mt-1" onClick={copy}>Copy code</button></div></div>
  <div className="border-t border-line pt-3"><Link className="btn-ghost btn-sm" href="/app/customer/rewards">Browse rewards catalogue</Link></div>
  <div className="border-t border-line pt-3"><p className="text-sm font-medium">Have a referral code?</p><div className="mt-2 flex gap-2"><input className="field" value={code} onChange={e=>setCode(e.target.value)} placeholder="Enter referral code"/><button type="button" className="btn-ghost btn-sm" disabled={busy||code.trim().length<4} onClick={claim}>{busy?'Saving…':'Claim'}</button></div></div>
  <p className="text-xs text-muted">Points are earned only after a completed, fully paid appointment. Referral rewards are issued after the referred customer completes their first qualifying paid visit. Current points cannot be redeemed until the salon publishes a rewards catalogue.</p>
 </section>;
}
