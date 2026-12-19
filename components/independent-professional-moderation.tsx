'use client';

import { useState } from 'react';
import { createClient } from '@/lib/supabase/browser';

type QueueItem = {
  entity_type: 'professional_profile'|'portfolio_item'|'verification';
  entity_id: string;
  provider_account_id: string;
  professional_profile_id: string;
  subject: string;
  status: string;
  submitted_at: string;
  review_note: string|null;
  application_id?: string|null;
  application_status?: string|null;
  application_reviewer_note?: string|null;
};
type DocumentItem = {id:string;document_kind:string;mime_type:string;file_size_bytes:number;signed_url:string};

const dateLabel=(value:string)=>new Intl.DateTimeFormat('en-KE',{dateStyle:'medium',timeStyle:'short',timeZone:'Africa/Nairobi'}).format(new Date(value));

export function IndependentProfessionalModeration({initial}:{initial:QueueItem[]}) {
  const [rows,setRows]=useState(initial);
  const [notes,setNotes]=useState<Record<string,string>>({});
  const [documents,setDocuments]=useState<Record<string,DocumentItem[]>>({});
  const [busy,setBusy]=useState('');
  const [loadingDocs,setLoadingDocs]=useState('');
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');

  async function loadDocuments(item:QueueItem) {
    setLoadingDocs(item.entity_id);setError('');
    try {
      const response=await fetch(`/api/admin/marketplace/verification/${item.entity_id}`,{cache:'no-store'});
      const payload=await response.json() as {documents?:DocumentItem[];error?:string};
      if(!response.ok)throw new Error(payload.error||'Verification documents could not be loaded.');
      setDocuments(current=>({...current,[item.entity_id]:payload.documents??[]}));
    } catch(e) {
      setError(e instanceof Error?e.message:'Verification documents could not be loaded.');
    } finally {setLoadingDocs('');}
  }

  async function moderate(item:QueueItem,decision:'approve'|'reject'|'start_review'|'request_changes') {
    if(busy)return;
    const note=(notes[item.entity_id]??'').trim();
    if((decision==='reject'||decision==='request_changes')&&note.length<5){setError('Enter a clear rejection reason of at least five characters.');return;}
    const label=decision==='approve'?'approve':decision==='reject'?'reject':decision==='request_changes'?'request changes for':'move into review';
    if(decision!=='start_review'&&!window.confirm(`Are you sure you want to ${label} this ${item.entity_type.replace('_',' ')}?`))return;
    setBusy(item.entity_id);setError('');setNotice('');
    try {
      const db=createClient();
      let result:{error:any;data:any};
      if(item.entity_type==='professional_profile' && item.application_id) {
        const response=await fetch('/api/admin/marketplace/applications/'+item.application_id,{
          method:'POST',
          headers:{'Content-Type':'application/json'},
          body:JSON.stringify({decision,reviewer_note:note})
        });
        const payload=await response.json() as {error?:string;application?:{application_status:string}};
        if(!response.ok)throw new Error(payload.error||'The application review decision was not accepted.');
        setRows(current=>current.filter(row=>row.entity_id!==item.entity_id));
        setNotice(decision==='approve'?'Professional application approved.':decision==='request_changes'?'Changes requested. The professional can update and resubmit the application.':'Professional application rejected.');
        return;
      } else if(item.entity_type==='professional_profile') {
        if(decision==='request_changes')throw new Error('This legacy profile has no linked application record; request changes is unavailable.');
        result=await db.from('professional_profiles').update({
          publication_status:decision==='approve'?'published':'rejected',
          discoverable:decision==='approve',
          rejection_reason:decision==='reject'?note:null
        }).eq('id',item.entity_id).eq('publication_status','pending_review').select('id').maybeSingle();
      } else if(item.entity_type==='portfolio_item') {
        result=await db.from('professional_portfolio_items').update({
          moderation_status:decision==='approve'?'approved':'rejected',
          moderation_note:decision==='reject'?note:null
        }).eq('id',item.entity_id).eq('moderation_status','pending').select('id').maybeSingle();
      } else {
        const nextStatus=decision==='start_review'?'under_review':decision==='approve'?'verified':'rejected';
        if(decision==='approve'&&item.status!=='under_review')throw new Error('Move this verification into review before approving it.');
        if(decision==='reject'&&item.status!=='under_review')throw new Error('Move this verification into review before rejecting it.');
        result=await db.from('professional_verifications').update({
          status:nextStatus,
          reviewer_note:decision==='reject'?note:null
        }).eq('id',item.entity_id).eq('status',item.status).select('id,status').maybeSingle();
      }
      if(result.error)throw new Error('The moderation action was not accepted. Refresh the queue and confirm your platform administrator access.');
      if(!result.data)throw new Error('No record was updated. Its status may have changed; refresh the queue before trying again.');
      if(item.entity_type==='verification'&&decision==='start_review') {
        setRows(current=>current.map(row=>row.entity_id===item.entity_id?{...row,status:'under_review'}:row));
        setNotice('Verification moved into review. Inspect the private document before making a decision.');
      } else {
        setRows(current=>current.filter(row=>row.entity_id!==item.entity_id));
        setNotice('Moderation decision saved and recorded in the audit history.');
      }
    } catch(e) {
      setError(e instanceof Error?e.message:'Moderation action failed. Refresh the queue before retrying.');
    } finally {setBusy('');}
  }

  return <section className="space-y-4">
    {error&&<p role="alert" className="rounded-xl border border-danger/30 bg-danger/5 p-3 text-sm text-danger">{error}</p>}
    {notice&&<p role="status" className="rounded-xl border border-line bg-champagne/40 p-3 text-sm">{notice}</p>}
    <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm text-muted">{rows.length} item{rows.length===1?'':'s'} awaiting action</p><button type="button" className="btn-ghost" onClick={()=>window.location.reload()}>Refresh queue</button></div>
    {!rows.length?<div className="card py-12 text-center"><h2 className="font-semibold">No professional submissions waiting</h2><p className="mt-2 text-sm text-muted">New profile, portfolio and verification submissions will appear here.</p></div>:
      <ul className="space-y-4">{rows.map(item=><li key={item.entity_id} className="card space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><span className="rounded-full bg-champagne px-3 py-1 text-xs font-medium capitalize">{item.entity_type.replace('_',' ')}</span><h2 className="mt-3 text-lg font-semibold">{item.subject}</h2><p className="mt-1 text-xs text-muted">Submitted {dateLabel(item.submitted_at)}</p><p className="mt-1 text-xs text-muted">Status: <span className="font-medium capitalize">{item.status.replace('_',' ')}</span></p>{item.application_status&&<p className="mt-1 text-xs text-muted">Application: <span className="font-medium capitalize">{item.application_status.replaceAll('_',' ')}</span></p>}</div>
          {item.entity_type==='verification'&&<button type="button" className="btn-ghost" disabled={loadingDocs===item.entity_id} onClick={()=>loadDocuments(item)}>{loadingDocs===item.entity_id?'Loading…':'View private documents'}</button>}
        </div>
        {documents[item.entity_id]?.length>0&&<div className="rounded-xl border border-line p-3"><p className="mb-2 text-sm font-medium">Private verification documents (temporary secure links)</p><ul className="space-y-2">{documents[item.entity_id].map(doc=><li key={doc.id} className="flex flex-wrap items-center justify-between gap-2 text-sm"><span>{doc.document_kind.replaceAll('_',' ')} · {doc.mime_type} · {(doc.file_size_bytes/1024).toFixed(0)} KB</span><a className="link" href={doc.signed_url} target="_blank" rel="noreferrer">Open document</a></li>)}</ul><p className="mt-2 text-xs text-muted">Links expire after five minutes. Do not copy them into tickets or messages.</p></div>}
        {(item.application_reviewer_note||item.review_note)&&<p className="text-sm text-muted">Previous note: {item.application_reviewer_note||item.review_note}</p>}
        {item.entity_type!=='verification'||item.status==='under_review'?<label className="block text-sm">Reviewer note {item.entity_type==='professional_profile'||item.entity_type==='portfolio_item'?'(required when rejecting)':'(required when rejecting)'}<textarea className="field mt-1 min-h-20 w-full" value={notes[item.entity_id]??''} onChange={e=>setNotes(current=>({...current,[item.entity_id]:e.target.value}))} maxLength={1000} placeholder="Add a reason or moderation note…" /></label>:null}
        <div className="flex flex-wrap gap-2">
          {item.entity_type==='verification'&&item.status==='submitted'?<button type="button" className="btn" disabled={busy===item.entity_id} onClick={()=>moderate(item,'start_review')}>{busy===item.entity_id?'Saving…':'Start verification review'}</button>:<>
            <button type="button" className="btn" disabled={busy===item.entity_id} onClick={()=>moderate(item,'approve')}>{busy===item.entity_id?'Saving…':item.entity_type==='verification'?'Verify professional':'Approve'}</button>
            {item.entity_type==='professional_profile'&&item.application_id&&<button type="button" className="btn-ghost" disabled={busy===item.entity_id} onClick={()=>moderate(item,'request_changes')}>Request changes</button>}
            <button type="button" className="btn-ghost text-danger" disabled={busy===item.entity_id} onClick={()=>moderate(item,'reject')}>Reject</button>
          </>}
        </div>
      </li>)}</ul>}
  </section>;
}
