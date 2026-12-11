'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Image from 'next/image';
import { createCheckinQrSvg } from '@/lib/salon/checkin-qr';

type Branch = { id: string; name: string; code: string; active: boolean };
type QrState = { url?: string; createdAt?: string; needsRotation?: boolean; loading: boolean };

export function BranchCheckinQrManager({ branches }: { branches: Branch[] }) {
  const [qrByBranch,setQrByBranch]=useState<Record<string,QrState>>({});
  const [busy,setBusy]=useState('');
  const [error,setError]=useState('');
  const activeBranches=useMemo(()=>branches.filter(branch=>branch.active),[branches]);

  const load=useCallback(async (branchId:string) => {
    setQrByBranch(current=>({...current,[branchId]:{...current[branchId],loading:true}}));
    try {
      const response=await fetch(`/api/v1/salon/branches/${branchId}/checkin-qr`,{cache:'no-store'});
      const result=await response.json().catch(()=>({}));
      if(!response.ok)throw new Error(result.error?.message??'Could not retrieve the saved QR code.');
      const data=result.data;
      setQrByBranch(current=>({...current,[branchId]:{
        loading:false,url:data?.checkInUrl,createdAt:data?.createdAt,needsRotation:Boolean(data?.needsRotation)
      }}));
    } catch(cause) {
      setError(cause instanceof Error?cause.message:'Could not retrieve the saved QR code.');
      setQrByBranch(current=>({...current,[branchId]:{...current[branchId],loading:false}}));
    }
  },[]);

  useEffect(()=>{ for(const branch of activeBranches) void load(branch.id); },[activeBranches,load]);

  async function rotate(branchId:string) {
    const current=qrByBranch[branchId];
    if((current?.url||current?.needsRotation)&&!window.confirm('Rotating this QR immediately invalidates every printed copy of the current code. Continue only if you are ready to replace them at the branch.'))return;
    setBusy(branchId);setError('');
    try {
      const response=await fetch(`/api/v1/salon/branches/${branchId}/checkin-qr`,{method:'POST'});
      const result=await response.json().catch(()=>({}));
      if(!response.ok)throw new Error(result.error?.message??'Could not generate a check-in link.');
      setQrByBranch(state=>({...state,[branchId]:{loading:false,url:result.data.checkInUrl,createdAt:result.data.tokenCreatedAt}}));
    } catch(cause) {setError(cause instanceof Error?cause.message:'Network error. Please retry.');}
    finally {setBusy('');}
  }

  async function copy(url:string) {
    try { await navigator.clipboard.writeText(url); }
    catch { setError('Copy was blocked by the browser. Select and copy the link shown below.'); }
  }

  return <section className="card space-y-3">
    <div><h2 className="font-semibold">Entrance QR check-in</h2><p className="text-sm text-muted">The active QR link is encrypted at rest and can be retrieved after a reload. QR artwork is generated inside this application; the check-in credential is not sent to an external image service.</p></div>
    {error&&<p role="alert" className="text-sm text-danger">{error}</p>}
    <div className="space-y-3">{activeBranches.map(branch=>{
      const state=qrByBranch[branch.id];
      const qrSvg=state?.url?createCheckinQrSvg(state.url):'';
      const qrImage=qrSvg?`data:image/svg+xml;charset=utf-8,${encodeURIComponent(qrSvg)}`:undefined;
      return <div key={branch.id} className="rounded-xl border border-line p-3">
        <div className="flex flex-wrap items-center justify-between gap-2"><div><p className="font-medium">{branch.name}</p><p className="text-xs text-muted">{branch.code}</p></div>
          <button type="button" className="btn-ghost btn-sm" disabled={!!busy||state?.loading} onClick={()=>rotate(branch.id)}>
            {busy===branch.id?'Generating…':state?.url?'Rotate QR code':state?.needsRotation?'Replace legacy QR':'Generate QR code'}
          </button>
        </div>
        {state?.loading&&<p className="mt-3 text-xs text-muted">Retrieving saved QR credential…</p>}
        {state?.needsRotation&&<p className="mt-3 rounded-lg bg-surface p-3 text-xs text-muted">This QR was created before encrypted recovery was introduced. It will continue to work, but its original link cannot be recovered. Rotate once and replace the printed code to enable persistent retrieval.</p>}
        {state?.url&&qrImage&&<div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-start">
          <div className="w-56 max-w-full rounded-xl border border-line bg-white p-3"><Image src={qrImage} alt={`Branch check-in QR code for ${branch.name}`} width={420} height={420} unoptimized className="h-auto w-full" /></div>
          <div className="min-w-0 flex-1 space-y-2">
            <p className="break-all rounded-lg bg-surface p-2 text-xs">{state.url}</p>
            {state.createdAt&&<p className="text-xs text-muted">Active since {new Date(state.createdAt).toLocaleString('en-KE',{dateStyle:'medium',timeStyle:'short',timeZone:'Africa/Nairobi'})}</p>}
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn-ghost btn-sm" onClick={()=>void copy(state.url!)}>Copy check-in link</button>
              <a className="btn-ghost btn-sm" href={qrImage} download={`lilland-${branch.code.toLowerCase()}-check-in-qr.svg`}>Download printable QR (SVG)</a>
            </div>
            <p className="text-xs text-muted">Print the SVG at high resolution and test it with a phone camera before displaying it at the entrance. Keep the QR visible and unobstructed.</p>
          </div>
        </div>}
      </div>;
    })}</div>
  </section>;
}
