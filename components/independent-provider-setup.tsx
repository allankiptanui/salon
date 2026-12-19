'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';

type Profile = { id: string; display_name: string; headline: string | null; bio: string | null; years_experience: number | null; publication_status: string; rejection_reason?: string | null };
type Service = { id: string; name: string; category: string; duration_minutes: number; price_minor: number; publication_status: string };
type ApplicationProgress = { id: string; application_status: string; reviewer_note: string | null; current_section: string; sections: Array<{ section_key: string; section_status: string; completed_at: string | null }> };

export function IndependentProviderSetup({ accountId, accountName, initialDeliveryMode, profile, services, applicationProgress }: {
  accountId: string | null; accountName: string; initialDeliveryMode: 'studio' | 'mobile' | null; profile: Profile | null; services: Service[]; applicationProgress: ApplicationProgress | null;
}) {
  const router = useRouter();
  const [name, setName] = useState(accountName);
  const [displayName, setDisplayName] = useState(profile?.display_name ?? '');
  const [headline, setHeadline] = useState(profile?.headline ?? '');
  const [bio, setBio] = useState(profile?.bio ?? '');
  const [experience, setExperience] = useState(profile?.years_experience?.toString() ?? '');
  const [serviceName, setServiceName] = useState('');
  const [category, setCategory] = useState('Hair');
  const [duration, setDuration] = useState('60');
  const [price, setPrice] = useState('');
  const [description, setDescription] = useState('');
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [deliveryModes, setDeliveryModes] = useState<string[]>(initialDeliveryMode ? [initialDeliveryMode] : []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  
  useEffect(() => {
    if (!accountId) return;
    let cancelled = false;
    fetch('/api/v1/professionals/setup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'refresh_progress', provider_account_id: accountId })
    }).then(async response => {
      if (response.ok && !cancelled) router.refresh();
    }).catch(() => {
      // A later page refresh retries progress synchronization.
    });
    return () => { cancelled = true; };
  }, [accountId, router]);

  const sectionLabels: Record<string, string> = {
    professional_profile: 'Professional profile',
    services: 'Services',
    locations: 'Locations and service areas',
    availability: 'Availability',
    verification: 'Professional verification',
    booking_policy: 'Booking policies',
    payout_readiness: 'Payout readiness'
  };
  const completedSections = applicationProgress?.sections.filter(section => section.section_status === 'completed').length ?? 0;
  const totalSections = 7;
  const progressPercent = Math.round((completedSections / totalSections) * 100);


  async function createAccount() {
    setBusy(true); setError(''); setNotice('');
    try {
      const response = await fetch('/api/v1/professionals/setup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'create_account', account_name: name.trim() }) });
      const body = await response.json();
      if (!response.ok) setError(body.error?.message ?? 'The provider account could not be created. Please try again.');
      else { setNotice('Provider account created. Continue with your professional profile.'); router.refresh(); }
    } catch { setError('The connection was interrupted. Refresh before trying again.'); }
    finally { setBusy(false); }
  }

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!accountId) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const response = await fetch('/api/v1/professionals/setup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
        action: 'save_profile', provider_account_id: accountId, ...(profile ? { profile_id: profile.id } : {}),
        display_name: displayName.trim(), headline: headline.trim() || null, bio: bio.trim() || null,
        years_experience: experience ? Number(experience) : null
      }) });
      const body = await response.json();
      if (!response.ok) setError(body.error?.message ?? 'Profile could not be saved. Refresh and confirm your provider access.');
      else { setNotice('Professional profile saved as a draft.'); router.refresh(); }
    } catch { setError('The connection was interrupted. Refresh before trying again.'); }
    finally { setBusy(false); }
  }

  async function uploadProfileImage(kind: 'avatar' | 'cover') {
    if (!accountId || !profile || busy) return;
    const file = kind === 'avatar' ? avatarFile : coverFile;
    if (!file) { setError(`Choose a ${kind === 'avatar' ? 'profile' : 'cover'} image first.`); return; }
    setBusy(true); setError(''); setNotice('');
    try {
      const form = new FormData();
      form.set('provider_account_id', accountId);
      form.set('professional_profile_id', profile.id);
      form.set('kind', kind);
      form.set('file', file);
      const response = await fetch('/api/v1/professionals/profile-media', { method: 'POST', body: form });
      const body = await response.json();
      if (!response.ok) setError(body.error ?? 'The profile image could not be uploaded.');
      else {
        if (kind === 'avatar') setAvatarFile(null); else setCoverFile(null);
        setNotice(kind === 'avatar' ? 'Profile photograph updated.' : 'Cover photograph updated.');
        router.refresh();
      }
    } catch { setError('The connection was interrupted. Refresh to confirm the image upload.'); }
    finally { setBusy(false); }
  }

  async function publishService(serviceId:string) {
    if (busy || profile?.publication_status!=='published') return;
    setBusy(true); setError(''); setNotice('');
    try {
      const response = await fetch('/api/v1/professionals/setup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
        action: 'publish_service', provider_account_id: accountId, professional_profile_id: profile.id, service_id: serviceId
      }) });
      const body = await response.json();
      if (!response.ok) setError(body.error?.message ?? 'The service could not be published. Check its delivery configuration.');
      else { setNotice('Service published. It can now appear in marketplace search when its delivery configuration is valid.'); router.refresh(); }
    } catch { setError('The connection was interrupted. Refresh to confirm the service publication status.'); }
    finally {setBusy(false);}
  }

  async function submitProfile() {
    if (!profile || busy) return;
    if (!window.confirm('Submit this professional profile for platform review? You can continue editing after submission only if it is returned for changes.')) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const response = await fetch('/api/v1/professionals/setup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
        action: 'submit_profile', provider_account_id: accountId, professional_profile_id: profile.id
      }) });
      const body = await response.json();
      if (!response.ok) setError(body.error?.message ?? 'The profile could not be submitted. Complete the profile details and try again.');
      else { setNotice('Profile submitted for platform review. It will become discoverable only after approval.'); router.refresh(); }
    } catch {
      setError('The connection was interrupted. Refresh the page to confirm whether the profile was submitted.');
    } finally { setBusy(false); }
  }

  async function addService(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!accountId || !profile) return;
    setBusy(true); setError(''); setNotice('');
    const amount = Math.round(Number(price) * 100);
    if (!deliveryModes.length) { setError('Choose at least one service delivery method: studio, mobile, or both.'); setBusy(false); return; }
    if (!Number.isFinite(amount) || amount < 0) { setError('Enter a valid price in KES.'); setBusy(false); return; }
    try {
      const response = await fetch('/api/v1/professionals/setup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
        action: 'add_service', provider_account_id: accountId, professional_profile_id: profile.id,
        name: serviceName.trim(), description: description.trim() || null, category: category.trim(),
        duration_minutes: Number(duration), price_minor: amount, delivery_modes: deliveryModes
      }) });
      const body = await response.json();
      if (!response.ok) setError(body.error?.message ?? 'Service could not be saved. Check the service details.');
      else { setServiceName(''); setDescription(''); setPrice(''); setDeliveryModes([]); setNotice('Service saved as a draft.'); router.refresh(); }
    } catch { setError('The connection was interrupted. Refresh before trying again.'); }
    finally { setBusy(false); }
  }

  return <div className="space-y-6">
    {error && <p role="alert" className="rounded-xl border border-danger/30 bg-danger/5 p-3 text-sm text-danger">{error}</p>}
    {notice && <p role="status" className="rounded-xl bg-champagne/40 p-3 text-sm">{notice}</p>}
    {applicationProgress && <section className="card space-y-4" aria-label="Application progress">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><p className="eyebrow">Your application</p><h2 className="text-xl font-semibold">Setup progress</h2><p className="mt-1 text-sm text-muted">Your progress is saved automatically and is available when you sign in again.</p></div>
        <span className="rounded-full border border-line px-3 py-1 text-xs font-medium capitalize">{applicationProgress.application_status.replaceAll('_',' ')}</span>
      </div>
      <div className="flex items-center justify-between text-sm"><span>{completedSections} of {totalSections} sections complete</span><span className="font-semibold tabular-nums">{progressPercent}%</span></div>
      <div className="h-2 overflow-hidden rounded-full bg-surface-muted"><div className="h-full rounded-full bg-charcoal transition-all" style={{ width: progressPercent + '%' }} /></div>
      <ol className="grid gap-2 sm:grid-cols-2">
        {applicationProgress.sections.map(section => <li key={section.section_key} className="flex items-center justify-between gap-3 rounded-lg border border-line p-3 text-sm">
          <span>{sectionLabels[section.section_key] ?? section.section_key}</span>
          <span className="shrink-0 text-xs capitalize text-muted">{section.section_status.replaceAll('_',' ')}</span>
        </li>)}
      </ol>
      <p className="text-xs text-muted">Next section: {sectionLabels[applicationProgress.current_section] ?? applicationProgress.current_section}</p>
    </section>}
    {!accountId ? <section className="card space-y-4">
      <div><p className="eyebrow">Step 1</p><h2 className="text-xl font-semibold">Create your independent provider account</h2><p className="mt-1 text-sm text-muted">This account is separate from salon branch memberships and uses your existing Lilland sign-in.</p></div>
      <label className="block text-sm font-medium">Business or professional account name<input className="input mt-1 w-full" value={name} onChange={e=>setName(e.target.value)} maxLength={120} required /></label>
      <button className="btn" disabled={busy || name.trim().length < 2} onClick={createAccount}>{busy?'Creating…':'Create provider account'}</button>
    </section> : <>
      <section className="card space-y-4">
        <div><p className="eyebrow">Step 1 · Professional identity</p><h2 className="text-xl font-semibold">Your public professional profile</h2><p className="mt-1 text-sm text-muted">Use the name and description customers should see in marketplace search. Your profile remains a draft until it is reviewed and published.</p></div>
        <form className="space-y-3" onSubmit={saveProfile}>
          <label className="block text-sm font-medium">Display name<input className="input mt-1 w-full" value={displayName} onChange={e=>setDisplayName(e.target.value)} minLength={2} maxLength={100} required /></label>
          <label className="block text-sm font-medium">Professional headline<input className="input mt-1 w-full" value={headline} onChange={e=>setHeadline(e.target.value)} maxLength={140} placeholder="e.g. Natural hair and protective styling specialist" /></label>
          <label className="block text-sm font-medium">About your work<textarea className="input mt-1 w-full" rows={4} value={bio} onChange={e=>setBio(e.target.value)} maxLength={3000} /></label>
          <label className="block text-sm font-medium">Years of experience<input className="input mt-1 w-full" type="number" min="0" max="70" value={experience} onChange={e=>setExperience(e.target.value)} /></label>
          <button className="btn" disabled={busy || displayName.trim().length < 2}>{busy?'Saving…':'Save profile draft'}</button>
        </form>
        {profile && <div className="rounded-xl border border-line p-4">
          <h3 className="font-semibold">Profile photography</h3>
          <p className="mt-1 text-xs text-muted">Upload a clear JPEG, PNG or WebP image (maximum 8 MB). Images are stored privately and only shown through the public profile when it is published.</p>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <label className="block text-sm font-medium">Profile photograph<input className="input mt-1 w-full" type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>setAvatarFile(e.target.files?.[0]??null)} /></label>
              <button type="button" className="btn-ghost" disabled={busy||!avatarFile} onClick={()=>uploadProfileImage('avatar')}>{busy?'Uploading…':'Upload profile photograph'}</button>
            </div>
            <div className="space-y-2">
              <label className="block text-sm font-medium">Cover photograph<input className="input mt-1 w-full" type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>setCoverFile(e.target.files?.[0]??null)} /></label>
              <button type="button" className="btn-ghost" disabled={busy||!coverFile} onClick={()=>uploadProfileImage('cover')}>{busy?'Uploading…':'Upload cover photograph'}</button>
            </div>
          </div>
        </div>}
        {profile && <div className="space-y-2">
          <p className="text-xs text-muted">Publication status: <span className="font-medium capitalize">{profile.publication_status.replace('_',' ')}</span></p>
          {profile.publication_status==='rejected'&&(applicationProgress?.reviewer_note||profile.rejection_reason)&&<p className="rounded-lg bg-danger/5 p-3 text-sm text-danger">Reviewer feedback: {applicationProgress?.reviewer_note||profile.rejection_reason}</p>}
          {applicationProgress?.application_status==='rejected'&&<p role="status" className="rounded-lg border border-danger/30 p-3 text-sm">This application has been rejected and cannot be resubmitted. Contact platform support if you believe this decision needs review.</p>}
          {['draft','rejected'].includes(profile.publication_status)&&applicationProgress?.application_status!=='rejected'&&<button type="button" className="btn" disabled={busy} onClick={submitProfile}>{busy?'Submitting…':applicationProgress?.application_status==='changes_requested'?'Resubmit application':'Submit profile for review'}</button>}
          {profile.publication_status==='pending_review'&&<p className="text-sm text-muted">Your profile is in the platform review queue. It will not appear in public search until approved.</p>}
          {profile.publication_status==='published'&&<p className="text-sm text-success">Your profile is approved. Configure and publish your services and availability to accept bookings.</p>}
        </div>}
      </section>
      <section className="card space-y-4">
        <div><p className="eyebrow">Step 2 · Service catalogue</p><h2 className="text-xl font-semibold">Add a service</h2><p className="mt-1 text-sm text-muted">Prices are entered in Kenyan shillings. Services are saved as drafts and are not bookable until configured and published.</p><p className="mt-2 text-xs text-muted">Before adding a service, configure at least one active location in Locations and availability: an independent studio or meeting point for studio services, and a mobile service area for mobile services. A service offered in both modes needs both configurations.</p></div>
        {!profile ? <p className="text-sm text-muted">Save your professional profile before adding services.</p> : <>
          <form className="grid gap-3 sm:grid-cols-2" onSubmit={addService}>
            <label className="block text-sm font-medium sm:col-span-2">Service name<input className="input mt-1 w-full" value={serviceName} onChange={e=>setServiceName(e.target.value)} minLength={2} maxLength={120} required /></label>
            <label className="block text-sm font-medium">Category<input className="input mt-1 w-full" value={category} onChange={e=>setCategory(e.target.value)} minLength={2} maxLength={80} required /></label>
            <label className="block text-sm font-medium">Duration (minutes)<input className="input mt-1 w-full" type="number" min="5" max="720" step="5" value={duration} onChange={e=>setDuration(e.target.value)} required /></label>
            <label className="block text-sm font-medium">Price (KES)<input className="input mt-1 w-full" type="number" min="0" step="1" value={price} onChange={e=>setPrice(e.target.value)} required /></label>
            <fieldset className="sm:col-span-2 rounded-xl border border-line p-3">
              <legend className="px-1 text-sm font-medium">How can customers receive this service?</legend>
              <p className="mb-3 text-xs text-muted">Choose studio, mobile, or both. You can change these options later in Locations and availability.</p>
              <div className="flex flex-wrap gap-5 text-sm">
                <label className="flex items-center gap-2"><input type="checkbox" checked={deliveryModes.includes('studio')} onChange={e=>setDeliveryModes(current=>e.target.checked?[...current,'studio']:current.filter(mode=>mode!=='studio'))}/> At my studio</label>
                <label className="flex items-center gap-2"><input type="checkbox" checked={deliveryModes.includes('mobile')} onChange={e=>setDeliveryModes(current=>e.target.checked?[...current,'mobile']:current.filter(mode=>mode!=='mobile'))}/> At the customer's location (mobile)</label>
              </div>
              {!deliveryModes.length&&<p className="mt-2 text-xs text-muted">Select at least one delivery method.</p>}
            </fieldset>
            <label className="block text-sm font-medium sm:col-span-2">Description<textarea className="input mt-1 w-full" rows={3} value={description} onChange={e=>setDescription(e.target.value)} maxLength={3000} /></label>
            <div className="sm:col-span-2"><button className="btn" disabled={busy || serviceName.trim().length<2 || !price || !deliveryModes.length}>{busy?'Saving…':'Add service draft'}</button></div>
          </form>
          <div className="space-y-2">
            <h3 className="font-semibold">Your services</h3>
            {!services.length ? <p className="text-sm text-muted">No services added yet.</p> : services.map(service=><div key={service.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line p-3"><div><p className="font-medium">{service.name}</p><p className="text-xs text-muted">{service.category} · {service.duration_minutes} min · {service.publication_status}</p><p className="text-xs text-muted">KES {(service.price_minor/100).toLocaleString('en-KE')}</p></div>{service.publication_status==='draft'&&<button type="button" className="btn-ghost" disabled={busy||profile.publication_status!=='published'} onClick={()=>publishService(service.id)}>{busy?'Saving…':'Publish service'}</button>}</div>)}
          </div>
        </>}
      </section>
    </>}
  </div>;
}
