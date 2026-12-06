'use client';
import { useEffect,useState } from 'react';
import { useToast } from '@/components/ui/toast';

type State={connected:boolean;syncEnabled:boolean;connectedAt:string|null};
export function GoogleCalendarSettings({notice}:{notice?:string}){
 const [state,setState]=useState<State>({connected:false,syncEnabled:false,connectedAt:null});
 const [busy,setBusy]=useState(false);const {toast}=useToast();
 async function refresh(){const r=await fetch('/api/v1/integrations/google-calendar/status');if(r.ok)setState(await r.json());}
 useEffect(()=>{void refresh();},[]);
 async function disconnect(){
  setBusy(true);const r=await fetch('/api/v1/integrations/google-calendar/disconnect',{method:'POST'});setBusy(false);
  if(!r.ok){toast('Could not disconnect Google Calendar.','error');return;}
  setState({connected:false,syncEnabled:false,connectedAt:null});toast('Google Calendar disconnected.');
 }
 return <section className="card space-y-3">
  <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-semibold">Google Calendar</h2><p className="text-sm text-muted">Sync confirmed salon appointments to your Google Calendar.</p></div><span className={state.connected?'text-ok':'text-muted'}>{state.connected?'Connected':'Not connected'}</span></div>
  {notice==='connected'&&<p className="text-sm text-ok">Google Calendar connected successfully.</p>}
  {notice&&notice!=='connected'&&<p role="alert" className="text-sm text-danger">Google Calendar connection issue: {notice.replaceAll('_',' ')}.</p>}
  <p className="text-xs text-muted">Permission requested: create, update and delete events in the selected Google Calendar. Your refresh token is encrypted before storage. Disconnecting removes the saved connection and event mappings.</p>
  {state.connected?<button type="button" className="btn-ghost" disabled={busy} onClick={disconnect}>{busy?'Disconnecting…':'Disconnect Google Calendar'}</button>:<a className="btn inline-flex" href="/api/v1/integrations/google-calendar/connect">Connect Google Calendar</a>}
  {state.connectedAt&&<p className="text-xs text-muted">Connected {new Date(state.connectedAt).toLocaleString('en-KE')}</p>}
 </section>;
}
