'use client';

import { useEffect, useState } from 'react';

type Preferences = {
  theme: 'system' | 'forest' | 'light' | 'dark';
  density: 'comfortable' | 'compact';
  textSize: 'default' | 'large' | 'larger';
  contrast: 'normal' | 'high';
  reducedMotion: boolean;
  underlineLinks: boolean;
};
const defaults: Preferences = { theme:'forest', density:'comfortable', textSize:'default', contrast:'normal', reducedMotion:false, underlineLinks:false };

function normalize(value: Partial<Preferences> | null | undefined): Preferences {
  return {
    theme:value?.theme==='system'||value?.theme==='light'||value?.theme==='dark'?value.theme:'forest',
    density:value?.density==='compact'?'compact':'comfortable',
    textSize:value?.textSize==='large'||value?.textSize==='larger'?value.textSize:'default',
    contrast:value?.contrast==='high'?'high':'normal',
    reducedMotion:value?.reducedMotion===true,
    underlineLinks:value?.underlineLinks===true
  };
}
function applyPreferences(value: Preferences) {
  const root=document.documentElement;
  if(value.theme==='system') root.removeAttribute('data-theme'); else root.dataset.theme=value.theme;
  root.dataset.density=value.density; root.dataset.textSize=value.textSize; root.dataset.contrast=value.contrast;
  root.dataset.reducedMotion=value.reducedMotion?'true':'false';
  root.dataset.underlineLinks=value.underlineLinks?'true':'false';
}
export function AccessibilityPreferences({userId,role}:{userId:string;role:string}) {
  const storageKey=`lilland:display-preferences:${userId}`;
  const [preferences,setPreferences]=useState<Preferences>(defaults);
  const [ready,setReady]=useState(false);
  const [saving,setSaving]=useState(false);
  const [message,setMessage]=useState('Loading saved preferences…');
  useEffect(()=>{
    let active=true;
    async function load(){
      try{
        const response=await fetch('/api/v1/me/preferences',{cache:'no-store'});
        const json=await response.json().catch(()=>({}));
        if(!response.ok)throw new Error('Could not load account preferences.');
        const next=normalize(json.data?.preferences);
        if(!active)return;
        setPreferences(next);applyPreferences(next);
        try{localStorage.setItem(storageKey,JSON.stringify(next));}catch{}
        setMessage('Saved to your account. Your choices follow you across devices.');
      }catch{
        try{
          const saved=localStorage.getItem(storageKey);
          const next=normalize(saved?JSON.parse(saved):null);
          if(!active)return;
          setPreferences(next);applyPreferences(next);
          setMessage('Account sync is unavailable; using this browser’s saved preferences.');
        }catch{if(!active)return;applyPreferences(defaults);setMessage('Default Lilland display settings are active.');}
      }finally{if(active)setReady(true);}
    }
    void load();return()=>{active=false;};
  },[storageKey]);
  async function update<K extends keyof Preferences>(key:K,value:Preferences[K]){
    const next={...preferences,[key]:value};
    setPreferences(next);applyPreferences(next);setSaving(true);setMessage('Saving preferences…');
    try{
      const response=await fetch('/api/v1/me/preferences',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({preferences:next})});
      const json=await response.json().catch(()=>({}));
      if(!response.ok)throw new Error(json.error?.message??'Could not save preferences.');
      try{localStorage.setItem(storageKey,JSON.stringify(next));}catch{}
      setMessage('Saved to your account.');
    }catch(error){setMessage(error instanceof Error?error.message:'Could not save preferences. Please retry.');}
    finally{setSaving(false);}
  }
  async function reset(){
    setPreferences(defaults);applyPreferences(defaults);setSaving(true);setMessage('Restoring Lilland defaults…');
    try{
      const response=await fetch('/api/v1/me/preferences',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({preferences:defaults})});
      const json=await response.json().catch(()=>({}));
      if(!response.ok)throw new Error(json.error?.message??'Could not reset preferences.');
      try{localStorage.setItem(storageKey,JSON.stringify(defaults));}catch{}
      setMessage('Lilland defaults saved to your account.');
    }catch(error){setMessage(error instanceof Error?error.message:'Could not reset preferences. Please retry.');}
    finally{setSaving(false);}
  }
  return <section id="accessibility" className="card mt-6" aria-labelledby="accessibility-heading">
    <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="eyebrow">Personal settings</p><h2 id="accessibility-heading" className="mt-1 text-xl font-semibold">Appearance & accessibility</h2><p className="mt-1 max-w-2xl text-sm text-muted">Personalise your {role} workspace. These settings belong to your account and never change another person’s screen.</p></div><span className="badge bg-champagne text-brand">Account preference</span></div>
    <div className="mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
      <div><label className="label" htmlFor="display-theme">Colour theme</label><select id="display-theme" className="field" value={preferences.theme} disabled={!ready||saving} onChange={e=>void update('theme',e.target.value as Preferences['theme'])}><option value="forest">Forest luxury · recommended</option><option value="light">Soft ivory</option><option value="dark">Evergreen dark</option><option value="system">Use device setting</option></select><p className="help">Saved to your account and restored after sign-in.</p></div>
      <div><label className="label" htmlFor="display-density">Workspace density</label><select id="display-density" className="field" value={preferences.density} disabled={!ready||saving} onChange={e=>void update('density',e.target.value as Preferences['density'])}><option value="comfortable">Comfortable</option><option value="compact">Compact · less scrolling</option></select><p className="help">Compact mode tightens desktop spacing while keeping phone controls touch-friendly.</p></div>
      <div><label className="label" htmlFor="display-text-size">Text size</label><select id="display-text-size" className="field" value={preferences.textSize} disabled={!ready||saving} onChange={e=>void update('textSize',e.target.value as Preferences['textSize'])}><option value="default">Default</option><option value="large">Large</option><option value="larger">Extra large</option></select></div>
      <div><label className="label" htmlFor="display-contrast">Contrast</label><select id="display-contrast" className="field" value={preferences.contrast} disabled={!ready||saving} onChange={e=>void update('contrast',e.target.value as Preferences['contrast'])}><option value="normal">Standard contrast</option><option value="high">High contrast</option></select></div>
      <fieldset className="rounded-xl border border-line p-3"><legend className="px-1 text-sm font-medium">Motion and reading</legend><label className="flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" className="h-4 w-4 accent-brand" checked={preferences.reducedMotion} disabled={!ready||saving} onChange={e=>void update('reducedMotion',e.target.checked)}/>Reduce animations and movement</label><label className="flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" className="h-4 w-4 accent-brand" checked={preferences.underlineLinks} disabled={!ready||saving} onChange={e=>void update('underlineLinks',e.target.checked)}/>Always underline links</label></fieldset>
    </div>
    <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4"><p className="text-xs text-muted" role="status" aria-live="polite">{saving?'Saving…':message}</p><button type="button" className="btn-ghost btn-sm" disabled={!ready||saving} onClick={()=>void reset()}>Reset preferences</button></div>
  </section>;
}
