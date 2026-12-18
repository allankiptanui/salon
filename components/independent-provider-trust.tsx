'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/browser';

type PortfolioItem = { id:string; title:string; description:string|null; media_path:string; media_kind:'image'|'video'; visibility:string; moderation_status:string; display_order:number; signed_url?:string|null };
type Verification = { id:string; verification_type:string; status:string; submitted_at:string|null; reviewer_note:string|null };

const MAX_PORTFOLIO_BYTES = 50 * 1024 * 1024;
const MAX_VERIFICATION_BYTES = 15 * 1024 * 1024;
const verificationKinds = ['identity','professional_qualification','business_registration','address','other'] as const;
const documentKinds = ['identity_front','identity_back','qualification','registration','proof_of_address','other'] as const;

export function IndependentProviderTrust({ accountId, profileId, portfolio, verifications }: {
  accountId:string; profileId:string; portfolio:PortfolioItem[]; verifications:Verification[];
}) {
  const db = createClient();
  const router = useRouter();
  const [title,setTitle]=useState('');
  const [description,setDescription]=useState('');
  const [portfolioFile,setPortfolioFile]=useState<File|null>(null);
  const [consent,setConsent]=useState(false);
  const [verificationType,setVerificationType]=useState<(typeof verificationKinds)[number]>('identity');
  const [documentKind,setDocumentKind]=useState<(typeof documentKinds)[number]>('identity_front');
  const [verificationFile,setVerificationFile]=useState<File|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');

  function pathExtension(file:File) {
    const ext=file.name.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g,'') ?? '';
    return ext || (file.type==='application/pdf'?'pdf':file.type==='image/png'?'png':file.type==='image/webp'?'webp':file.type==='video/mp4'?'mp4':'jpg');
  }

  async function addPortfolio(event:FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(''); setNotice('');
    if(!portfolioFile || !consent || title.trim().length<2) { setError('Add a title, choose a file and confirm you have permission to publish the work.'); return; }
    if(!['image/jpeg','image/png','image/webp','video/mp4'].includes(portfolioFile.type) || portfolioFile.size>MAX_PORTFOLIO_BYTES) { setError('Choose a JPEG, PNG, WebP or MP4 file no larger than 50 MB.'); return; }
    setBusy(true);
    const {data:{user}}=await db.auth.getUser();
    if(!user){setError('Your session has expired. Sign in again.');setBusy(false);return;}
    const path=`${accountId}/${profileId}/${crypto.randomUUID()}.${pathExtension(portfolioFile)}`;
    const uploaded=await db.storage.from('professional-portfolio').upload(path,portfolioFile,{contentType:portfolioFile.type,upsert:false});
    if(uploaded.error){setError('The portfolio file could not be uploaded. Check your connection and try again.');setBusy(false);return;}
    const saved=await db.from('professional_portfolio_items').insert({
      provider_account_id:accountId,professional_profile_id:profileId,title:title.trim(),description:description.trim()||null,
      media_path:path,media_kind:portfolioFile.type==='video/mp4'?'video':'image',visibility:'pending_review',
      moderation_status:'pending',consent_confirmed:true,display_order:portfolio.length
    });
    if(saved.error){await db.storage.from('professional-portfolio').remove([path]);setError('The upload succeeded but its portfolio record could not be saved. The file upload was rolled back.');}
    else {setTitle('');setDescription('');setPortfolioFile(null);setConsent(false);setNotice('Portfolio item submitted for moderation. It will only appear publicly after approval.');router.refresh();}
    setBusy(false);
  }

  async function removePortfolio(item:PortfolioItem) {
    if(!window.confirm('Remove this portfolio item?')) return;
    setBusy(true);setError('');setNotice('');
    const removed=await db.from('professional_portfolio_items').delete().eq('id',item.id);
    if(removed.error){setError('The portfolio item could not be removed.');setBusy(false);return;}
    await db.storage.from('professional-portfolio').remove([item.media_path]);
    setNotice('Portfolio item removed.');router.refresh();setBusy(false);
  }

  async function submitVerification(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();setError('');setNotice('');
    if(!verificationFile){setError('Choose a verification document first.');return;}
    if(!['image/jpeg','image/png','image/webp','application/pdf'].includes(verificationFile.type)||verificationFile.size>MAX_VERIFICATION_BYTES){setError('Choose a JPEG, PNG, WebP or PDF file no larger than 15 MB.');return;}
    setBusy(true);
    const {data:{user}}=await db.auth.getUser();
    if(!user){setError('Your session has expired. Sign in again.');setBusy(false);return;}
    let record=verifications.find(v=>v.verification_type===verificationType);
    if(record && !['not_submitted','rejected'].includes(record.status)){setError('This verification is already submitted or under review. Wait for the review result before resubmitting.');setBusy(false);return;}
    if(!record){
      const created=await db.from('professional_verifications').insert({provider_account_id:accountId,professional_profile_id:profileId,verification_type:verificationType,status:'not_submitted'}).select('id,verification_type,status,submitted_at,reviewer_note').single();
      if(created.error||!created.data){setError('A verification request could not be created.');setBusy(false);return;}
      record=created.data as Verification;
    }
    const path=`${accountId}/${profileId}/${record.id}/${crypto.randomUUID()}.${pathExtension(verificationFile)}`;
    const uploaded=await db.storage.from('professional-verification').upload(path,verificationFile,{contentType:verificationFile.type,upsert:false});
    if(uploaded.error){setError('The private verification file could not be uploaded.');setBusy(false);return;}
    const doc=await db.from('professional_verification_documents').insert({
      verification_id:record.id,provider_account_id:accountId,storage_path:path,document_kind:documentKind,
      mime_type:verificationFile.type,file_size_bytes:verificationFile.size,uploaded_by:user.id
    });
    if(doc.error){await db.storage.from('professional-verification').remove([path]);setError('The file was uploaded but document registration failed; the upload was rolled back.');setBusy(false);return;}
    const submitted=await db.from('professional_verifications').update({status:'submitted'}).eq('id',record.id).in('status',['not_submitted','rejected']).select('id,status,submitted_at').maybeSingle();
    if(submitted.error||submitted.data?.status!=='submitted'){setError('The document is stored privately, but the verification status did not confirm submission. Refresh and check its current status before retrying.');setBusy(false);router.refresh();return;}
    setVerificationFile(null);setNotice('Verification submitted securely. Only authorized platform reviewers can access the document.');router.refresh();setBusy(false);
  }

  return <div className="space-y-6">
    {error&&<p role="alert" className="rounded-xl border border-danger/30 bg-danger/5 p-3 text-sm text-danger">{error}</p>}
    {notice&&<p role="status" className="rounded-xl bg-champagne/40 p-3 text-sm">{notice}</p>}
    <section className="card space-y-4">
      <div><p className="eyebrow">Portfolio</p><h2 className="text-xl font-semibold">Showcase your work</h2><p className="mt-1 text-sm text-muted">Uploads are private by default and submitted for moderation. Public display requires moderator approval and your consent.</p></div>
      <form onSubmit={addPortfolio} className="space-y-3">
        <label className="block text-sm font-medium">Project title<input className="input mt-1 w-full" value={title} onChange={e=>setTitle(e.target.value)} maxLength={120} required /></label>
        <label className="block text-sm font-medium">Description<textarea className="input mt-1 w-full" value={description} onChange={e=>setDescription(e.target.value)} maxLength={1000} rows={3}/></label>
        <label className="block text-sm font-medium">Photo or short video<input className="mt-1 block w-full text-sm" type="file" accept="image/jpeg,image/png,image/webp,video/mp4" onChange={e=>setPortfolioFile(e.target.files?.[0]??null)} required /></label>
        <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)} className="mt-1"/>I confirm I own this content or have permission from everyone shown to submit it for publication.</label>
        <button className="btn" disabled={busy||!portfolioFile||!consent}>{busy?'Working…':'Upload portfolio item'}</button>
      </form>
      <div className="grid gap-3 sm:grid-cols-2">
        {portfolio.map(item=><article key={item.id} className="rounded-xl border border-line p-3">
          {item.signed_url&&item.media_kind==='image'&&<img src={item.signed_url} alt={item.title} className="mb-3 aspect-video w-full rounded-lg object-cover"/>}
          {item.signed_url&&item.media_kind==='video'&&<video src={item.signed_url} controls className="mb-3 aspect-video w-full rounded-lg"/>}
          <p className="font-medium">{item.title}</p><p className="mt-1 text-xs text-muted">Visibility: {item.visibility.replace('_',' ')} · Review: {item.moderation_status}</p>
          {item.description&&<p className="mt-2 text-sm text-muted">{item.description}</p>}
          <button type="button" className="mt-3 text-sm text-danger underline" disabled={busy} onClick={()=>removePortfolio(item)}>Remove item</button>
        </article>)}
        {!portfolio.length&&<p className="text-sm text-muted">Your portfolio is empty.</p>}
      </div>
    </section>
    <section className="card space-y-4">
      <div><p className="eyebrow">Professional verification</p><h2 className="text-xl font-semibold">Submit verification documents</h2><p className="mt-1 text-sm text-muted">Documents are stored in a private bucket. They are not shown on your public profile and are accessible only to authorized reviewers.</p></div>
      <form onSubmit={submitVerification} className="space-y-3">
        <label className="block text-sm font-medium">Verification type<select className="input mt-1 w-full" value={verificationType} onChange={e=>{setVerificationType(e.target.value as typeof verificationType);setDocumentKind(e.target.value==='identity'?'identity_front':e.target.value==='professional_qualification'?'qualification':e.target.value==='business_registration'?'registration':e.target.value==='address'?'proof_of_address':'other');}}>{verificationKinds.map(x=><option key={x} value={x}>{x.replaceAll('_',' ')}</option>)}</select></label>
        <label className="block text-sm font-medium">Document type<select className="input mt-1 w-full" value={documentKind} onChange={e=>setDocumentKind(e.target.value as typeof documentKind)}>{documentKinds.map(x=><option key={x} value={x}>{x.replaceAll('_',' ')}</option>)}</select></label>
        <label className="block text-sm font-medium">Document file<input className="mt-1 block w-full text-sm" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={e=>setVerificationFile(e.target.files?.[0]??null)} required /></label>
        <button className="btn" disabled={busy||!verificationFile}>{busy?'Submitting…':'Upload and submit for review'}</button>
      </form>
      <div className="space-y-2">{verificationKinds.map(kind=>{const v=verifications.find(x=>x.verification_type===kind);return <div key={kind} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line p-3"><span className="text-sm font-medium capitalize">{kind.replaceAll('_',' ')}</span><span className="text-xs text-muted">{v? v.status.replaceAll('_',' '):'Not started'}{v?.submitted_at?' · '+new Date(v.submitted_at).toLocaleDateString():''}</span></div>;})}</div>
    </section>
  </div>;
}
