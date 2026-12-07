'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';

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
    <div><h2 className="font-semibold">Entrance QR check-in</h2><p className="text-sm text-muted">The active QR link is encrypted at rest and can be retrieved after a reload. Rotate only if a code is compromised or a printed copy must be invalidated.</p></div>
    {error&&<p role="alert" className="text-sm text-danger">{error}</p>}
    <div className="space-y-3">{activeBranches.map(branch=>{
      const state=qrByBranch[branch.id];
      return <div key={branch.id} className="rounded-xl border border-line p-3">
        <div className="flex flex-wrap items-center justify-between gap-2"><div><p className="font-medium">{branch.name}</p><p className="text-xs text-muted">{branch.code}</p></div>
          <button type="button" className="btn-ghost btn-sm" disabled={!!busy||state?.loading} onClick={()=>rotate(branch.id)}>
            {busy===branch.id?'Generating…':state?.url?'Rotate QR code':state?.needsRotation?'Replace legacy QR':'Generate QR code'}
          </button>
        </div>
        {state?.loading&&<p className="mt-3 text-xs text-muted">Retrieving saved QR credential…</p>}
        {state?.needsRotation&&<p className="mt-3 rounded-lg bg-surface p-3 text-xs text-muted">This QR was created before encrypted recovery was introduced. It will continue to work, but its original link cannot be recovered. Rotate once and replace the printed code to enable persistent retrieval.</p>}
        {state?.url&&<div className="mt-3 space-y-2">
          <p className="break-all rounded-lg bg-surface p-2 text-xs">{state.url}</p>
          {state.createdAt&&<p className="text-xs text-muted">Active since {new Date(state.createdAt).toLocaleString('en-KE',{dateStyle:'medium',timeStyle:'short',timeZone:'Africa/Nairobi'})}</p>}
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-ghost btn-sm" onClick={()=>void copy(state.url!)}>Copy check-in link</button>
            <a className="btn-ghost btn-sm" href={`https://api.qrserver.com/v1/create-qr-code/?size=420x420&data=${encodeURIComponent(state.url)}`} target="_blank" rel="noopener noreferrer">Open printable QR image</a>
          </div>
          <p className="text-xs text-muted">The QR contains only the public branch check-in URL. QR artwork is currently rendered by an external image service; the credential and check-in data remain on your salon system.</p>
        </div>}
      </div>;
    })}</div>
  </section>;
}
