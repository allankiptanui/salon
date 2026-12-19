'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/browser';

type Profile = { id: string; display_name: string; headline: string | null; bio: string | null; years_experience: number | null; publication_status: string; rejection_reason?: string | null };
type Service = { id: string; name: string; category: string; duration_minutes: number; price_minor: number; publication_status: string };

export function IndependentProviderSetup({ accountId, accountName, initialDeliveryMode, profile, services }: {
  accountId: string | null; accountName: string; initialDeliveryMode: 'studio' | 'mobile' | null; profile: Profile | null; services: Service[];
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
  const [deliveryModes, setDeliveryModes] = useState<string[]>(initialDeliveryMode ? [initialDeliveryMode] : []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const db = createClient();

  async function createAccount() {
    setBusy(true); setError(''); setNotice('');
    const { data: { user }, error: authError } = await db.auth.getUser();
    if (authError || !user) { setError('Please sign in again before creating your provider account.'); setBusy(false); return; }
    const { error: createError } = await db.rpc('create_independent_provider_account', { p_account_name: name.trim() });
    if (createError) setError(createError.message.includes('already') ? 'An independent provider account already exists. Refresh this page.' : 'The provider account could not be created. Please try again.');
    else { setNotice('Provider account created. Continue with your professional profile.'); router.refresh(); }
    setBusy(false);
  }

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!accountId) return;
    setBusy(true); setError(''); setNotice('');
    const { data: { user } } = await db.auth.getUser();
    if (!user) { setError('Your session has expired. Sign in again.'); setBusy(false); return; }
    const payload = { display_name: displayName.trim(), headline: headline.trim() || null, bio: bio.trim() || null,
      years_experience: experience ? Number(experience) : null, timezone: 'Africa/Nairobi' };
    const result = profile
      ? await db.from('professional_profiles').update(payload).eq('id', profile.id).select('id').maybeSingle()
      : await db.from('professional_profiles').insert({ ...payload, provider_account_id: accountId, user_id: user.id, created_by: user.id }).select('id').single();
    if (result.error || (profile && !result.data)) setError('Profile could not be saved. Refresh and confirm your provider access before retrying.');
    else { setNotice('Professional profile saved as a draft.'); router.refresh(); }
    setBusy(false);
  }

  async function publishService(serviceId:string) {
    if (busy || profile?.publication_status!=='published') return;
    setBusy(true); setError(''); setNotice('');
    try {
      const {data,error:publishError}=await db.from('independent_services')
        .update({publication_status:'published'})
        .eq('id',serviceId).eq('publication_status','draft')
        .select('id').maybeSingle();
      if(publishError) setError('The service could not be published. Confirm that your approved profile has a compatible active studio or mobile service area in Locations and availability.');
      else if(!data) setError('The service status has changed. Refresh the service catalogue before retrying.');
      else {setNotice('Service published. It can now appear in marketplace search when its delivery configuration is valid.');router.refresh();}
    } catch {
      setError('The connection was interrupted. Refresh to confirm the service publication status.');
    } finally {setBusy(false);}
  }

  async function submitProfile() {
    if (!profile || busy) return;
    if (!window.confirm('Submit this professional profile for platform review? You can continue editing after submission only if it is returned for changes.')) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const { data, error: submitError } = await db.from('professional_profiles')
        .update({ publication_status: 'pending_review' })
        .eq('id', profile.id)
        .in('publication_status', ['draft', 'rejected'])
        .select('id').maybeSingle();
      if (submitError) setError('The profile could not be submitted. Complete the profile details and try again.');
      else if (!data) setError('The profile was not submitted because its status has changed. Refresh and check the current review status.');
      else { setNotice('Profile submitted for platform review. It will become discoverable only after approval.'); router.refresh(); }
    } catch {
      setError('The connection was interrupted. Refresh the page to confirm whether the profile was submitted.');
    } finally { setBusy(false); }
  }

  async function addService(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!accountId || !profile) return;
    setBusy(true); setError(''); setNotice('');
    const { data: { user } } = await db.auth.getUser();
    if (!user) { setError('Your session has expired. Sign in again.'); setBusy(false); return; }
    const amount = Math.round(Number(price) * 100);
    if (!deliveryModes.length) { setError('Choose at least one service delivery method: studio, mobile, or both.'); setBusy(false); return; }
    if (!Number.isFinite(amount) || amount < 0) { setError('Enter a valid price in KES.'); setBusy(false); return; }
    const { error: insertError } = await db.from('independent_services').insert({
      provider_account_id: accountId, professional_profile_id: profile.id, name: serviceName.trim(),
      description: description.trim() || null, category: category.trim(), duration_minutes: Number(duration),
      price_minor: amount, currency_code: 'KES', created_by: user.id, delivery_modes: deliveryModes, publication_status: 'draft'
    });
    if (insertError) setError('Service could not be saved. Check the service name, category, duration and price.');
    else { setServiceName(''); setDescription(''); setPrice(''); setDeliveryModes([]); setNotice('Service saved as a draft.'); router.refresh(); }
    setBusy(false);
  }

  return <div className="space-y-6">
    {error && <p role="alert" className="rounded-xl border border-danger/30 bg-danger/5 p-3 text-sm text-danger">{error}</p>}
    {notice && <p role="status" className="rounded-xl bg-champagne/40 p-3 text-sm">{notice}</p>}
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
        {profile && <div className="space-y-2">
          <p className="text-xs text-muted">Publication status: <span className="font-medium capitalize">{profile.publication_status.replace('_',' ')}</span></p>
          {profile.publication_status==='rejected'&&profile.rejection_reason&&<p className="rounded-lg bg-danger/5 p-3 text-sm text-danger">Reviewer feedback: {profile.rejection_reason}</p>}
          {['draft','rejected'].includes(profile.publication_status)&&<button type="button" className="btn" disabled={busy} onClick={submitProfile}>{busy?'Submitting…':'Submit profile for review'}</button>}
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
