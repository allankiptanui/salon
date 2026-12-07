'use client';

import { useState } from 'react';

type Branch = { id: string; name: string; code: string; active: boolean };

export function BranchCheckinQrManager({ branches }: { branches: Branch[] }) {
  const [urls,setUrls]=useState<Record<string,string>>({});
  const [busy,setBusy]=useState('');
  const [error,setError]=useState('');
  async function rotate(branchId:string) {
    setBusy(branchId);setError('');
    try {
      const response=await fetch(`/api/v1/salon/branches/${branchId}/checkin-qr`,{method:'POST'});
      const result=await response.json().catch(()=>({}));
      if(!response.ok){setError(result.error?.message??'Could not generate a check-in link.');return;}
      setUrls(current=>({...current,[branchId]:result.data.checkInUrl}));
    } catch {setError('Network error. Please retry.');}
    finally {setBusy('');}
  }
  return <section className="card space-y-3">
    <div><h2 className="font-semibold">Entrance QR check-in</h2><p className="text-sm text-muted">Generate a branch-specific public check-in link. Rotating it revokes the previous QR link, so replace the printed QR at the entrance after rotation.</p></div>
    {error&&<p role="alert" className="text-sm text-danger">{error}</p>}
    <div className="space-y-3">{branches.filter(branch=>branch.active).map(branch=><div key={branch.id} className="rounded-xl border border-line p-3">
      <div className="flex flex-wrap items-center justify-between gap-2"><div><p className="font-medium">{branch.name}</p><p className="text-xs text-muted">{branch.code}</p></div>
        <button className="btn-ghost btn-sm" disabled={!!busy} onClick={()=>rotate(branch.id)}>{busy===branch.id?'Generating…':'Generate / rotate QR link'}</button>
      </div>
      {urls[branch.id]&&<div className="mt-3 space-y-2">
        <p className="break-all rounded-lg bg-surface p-2 text-xs">{urls[branch.id]}</p>
        <button className="btn-ghost btn-sm" onClick={()=>void navigator.clipboard.writeText(urls[branch.id])}>Copy check-in link</button>
        <p className="text-xs text-muted">Use this URL to create and print a QR code for the branch entrance. The QR points to the public check-in page, not to staff access.</p>
      </div>}
    </div>)}</div>
  </section>;
}
