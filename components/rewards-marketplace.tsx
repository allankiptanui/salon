'use client';
import { useEffect,useState } from 'react';
import { useToast } from '@/components/ui/toast';

type Branch={id:string;name:string};
export function RewardsMarketplace({branches}:{branches:Branch[]}){
 const [data,setData]=useState<any>(null);const [branch,setBranch]=useState(branches[0]?.id??'');const [busy,setBusy]=useState<string|null>(null);const {toast}=useToast();
 async function load(){const r=await fetch('/api/v1/salon/customer/rewards');const j=await r.json().catch(()=>({}));if(r.ok)setData(j.data);}
 useEffect(()=>{void load();},[]);
 async function redeem(id:string){setBusy(id);const r=await fetch('/api/v1/salon/customer/rewards',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({rewardId:id,branchId:branch})});const j=await r.json().catch(()=>({}));setBusy(null);if(!r.ok){toast(j.error?.message??'Reward redemption failed.','error');return;}toast('Reward request submitted. Check your in-app notifications.');await load();}
 if(!data)return <p className="card text-sm text-muted">Loading rewards…</p>;
 const available=(data.rewards??[]).filter((r:any)=>!r.branch_id||r.branch_id===branch);
 return <div className="space-y-6">
  <section className="card flex flex-wrap items-center justify-between gap-3"><div><p className="label">Available points</p><p className="text-2xl font-semibold">{data.balance}</p></div><label className="text-sm">Collection branch<select className="field mt-1" value={branch} onChange={e=>setBranch(e.target.value)}>{branches.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label></section>
  <section><h2 className="label mb-3">Rewards catalogue</h2>{!available.length?<p className="card text-sm text-muted">No rewards are currently available at this branch.</p>:<div className="grid gap-3 sm:grid-cols-2">{available.map((r:any)=><article key={r.id} className="card"><p className="font-semibold">{r.title}</p><p className="mt-1 text-sm text-muted">{r.description}</p><div className="mt-3 flex items-center justify-between gap-2"><strong>{r.points_cost} points</strong><button type="button" className="btn-ghost btn-sm" disabled={busy===r.id||data.balance<r.points_cost||(r.stock_limit!==null&&r.redeemed_count>=r.stock_limit)} onClick={()=>redeem(r.id)}>{busy===r.id?'Submitting…':data.balance<r.points_cost?'Not enough points':'Redeem'}</button></div></article>)}</div>}</section>
  <section><h2 className="label mb-3">Your redemptions</h2>{!data.redemptions?.length?<p className="card text-sm text-muted">You have not redeemed a reward yet.</p>:<div className="space-y-2">{data.redemptions.map((r:any)=><article key={r.id} className="card flex flex-wrap justify-between gap-3"><div><p className="font-medium">{r.salon_reward_catalog?.title??'Reward'}</p><p className="text-xs text-muted">{r.points_debited} points · {r.status} · {new Date(r.created_at).toLocaleDateString('en-KE')}</p></div><p className="font-mono text-sm">{r.redemption_code}</p></article>)}</div>}</section>
  <p className="text-xs text-muted">Redemptions are requests until approved by the branch. Points are returned if the salon rejects a request.</p>
 </div>;
}
