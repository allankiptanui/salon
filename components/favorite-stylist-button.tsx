'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useToast } from '@/components/ui/toast';

export function FavoriteStylistButton({ staffId, initial }: { staffId:string; initial:boolean }) {
  const [favourite,setFavourite]=useState(initial);
  const [busy,setBusy]=useState(false);
  const router=useRouter();
  const {toast}=useToast();
  async function toggle(){
    setBusy(true);
    const r=await fetch('/api/v1/salon/customer/favorites',{method:favourite?'DELETE':'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({staffId})});
    const j=await r.json().catch(()=>({}));
    setBusy(false);
    if(!r.ok){toast(j.error?.message??'Could not update favourite stylist.','error');return;}
    setFavourite(!favourite);
    toast(!favourite?'Stylist added to favourites.':'Stylist removed from favourites.');
    router.refresh();
  }
  return <button type="button" className="btn-ghost btn-sm" disabled={busy} onClick={toggle}>{busy?'Saving…':favourite?'★ Favourite':'☆ Add favourite'}</button>;
}
