'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/browser';

type Plan={id:string;plan_code:string;plan_name:string;audience:string;description:string|null;active:boolean};
type Version={id:string;plan_id:string;version_number:number;billing_interval:string;currency_code:string;amount_minor:number;trial_days:number;sales_enabled:boolean;sales_starts_at:string;sales_ends_at:string|null};
type Feature={id:string;feature_key:string;feature_name:string;value_type:string;description:string|null;active:boolean};
type FeatureLink={id:string;plan_version_id:string;feature_id:string;feature_value:any};
type Event={id:string;entity_type:string;entity_id:string;event_type:string;actor_user_id:string|null;event_data:any;created_at:string};

export function SubscriptionCatalogAdmin({plans,versions,features,featureLinks,events}:{plans:Plan[];versions:Version[];features:Feature[];featureLinks:FeatureLink[];events:Event[]}){
  const router=useRouter();const [busy,setBusy]=useState(false);const [error,setError]=useState('');const [notice,setNotice]=useState('');
  const [planCode,setPlanCode]=useState('');const [planName,setPlanName]=useState('');const [audience,setAudience]=useState('independent');const [description,setDescription]=useState('');
  const [versionPlan,setVersionPlan]=useState(plans[0]?.id??'');const [interval,setInterval]=useState('monthly');const [amount,setAmount]=useState('');const [trial,setTrial]=useState('0');
  const [featureKey,setFeatureKey]=useState('');const [featureName,setFeatureName]=useState('');const [featureType,setFeatureType]=useState('boolean');const [featureDescription,setFeatureDescription]=useState('');
  const [linkVersion,setLinkVersion]=useState(versions.find(v=>!v.sales_enabled)?.id??'');const [linkFeature,setLinkFeature]=useState(features[0]?.id??'');const [featureValue,setFeatureValue]=useState('true');

  useEffect(()=>{
    if(!plans.some(plan=>plan.id===versionPlan))setVersionPlan(plans[0]?.id??'');
    if(!versions.some(version=>version.id===linkVersion&&!version.sales_enabled))setLinkVersion(versions.find(version=>!version.sales_enabled)?.id??'');
    if(!features.some(feature=>feature.id===linkFeature&&feature.active))setLinkFeature(features.find(feature=>feature.active)?.id??'');
  },[plans,versions,features,versionPlan,linkVersion,linkFeature]);

  async function run(action:()=>PromiseLike<{error:any;data?:any}>,success:string){
    if(busy)return;setBusy(true);setError('');setNotice('');
    try{const result=await action();if(result.error)throw new Error(result.error.message||'Catalog action failed.');setNotice(success);router.refresh();}
    catch(e){setError(e instanceof Error?e.message:'Catalog action failed. Refresh and retry.');}
    finally{setBusy(false);}
  }
  async function createPlan(){
    if(!/^[a-z][a-z0-9_]{1,49}$/.test(planCode.trim())||planName.trim().length<1){setError('Use a valid lowercase plan code and a plan name.');return;}
    const db=createClient();await run(()=>db.rpc('admin_create_subscription_plan',{p_plan_code:planCode.trim(),p_plan_name:planName.trim(),p_audience:audience,p_description:description.trim()||null}), 'Subscription plan created.');
    setPlanCode('');setPlanName('');setDescription('');
  }
  async function createVersion(){
    const value=Number(amount);const days=Number(trial);
    if(!versionPlan||!amount.trim()||!Number.isFinite(value)||value<0||!Number.isInteger(days)||days<0||days>90){setError('Choose a plan and enter a valid KES amount and trial length.');return;}
    const db=createClient();await run(()=>db.rpc('admin_create_subscription_plan_version',{
      p_plan_id:versionPlan,p_billing_interval:interval,p_currency_code:'KES',p_amount_minor:Math.round(value*100),p_trial_days:days,p_sales_starts_at:new Date().toISOString(),p_sales_ends_at:null
    }),'Immutable subscription price version created. It is not on sale yet.');
    setAmount('');setTrial('0');
  }
  async function createFeature(){
    if(!/^[a-z][a-z0-9_.]{1,99}$/.test(featureKey.trim())||featureName.trim().length<1){setError('Use a valid feature key and feature name.');return;}
    const db=createClient();await run(()=>db.rpc('admin_create_subscription_feature',{p_feature_key:featureKey.trim(),p_feature_name:featureName.trim(),p_value_type:featureType,p_description:featureDescription.trim()||null}),'Subscription feature created.');
    setFeatureKey('');setFeatureName('');setFeatureDescription('');
  }
  async function saveFeature(){
    const version=versions.find(v=>v.id===linkVersion);const feature=features.find(f=>f.id===linkFeature);
    if(!version||version.sales_enabled||!feature){setError('Choose an unpublished price version and an active feature.');return;}
    let value:any=featureValue;
    if(feature.value_type==='boolean')value=featureValue==='true';
    if(feature.value_type==='integer'){value=Number(featureValue);if(!Number.isInteger(value)){setError('Enter a whole number for this feature.');return;}}
    if(feature.value_type==='number'){value=Number(featureValue);if(!Number.isFinite(value)){setError('Enter a valid number for this feature.');return;}}
    const db=createClient();await run(()=>db.rpc('admin_set_subscription_plan_version_feature',{p_plan_version_id:linkVersion,p_feature_id:linkFeature,p_feature_value:value}),'Feature entitlement saved to the unpublished price version.');
  }
  async function setPlanActive(plan:Plan){
    const db=createClient();await run(()=>db.rpc('admin_set_subscription_plan_active',{p_plan_id:plan.id,p_active:!plan.active}),plan.active?'Plan deactivated. Existing subscriptions are unchanged.':'Plan activated.');
  }
  async function setVersionSales(version:Version){
    if(!window.confirm(version.sales_enabled?'Stop selling this price version? Existing subscriptions will remain unchanged.':'Publish this price version for sale?'))return;
    const db=createClient();await run(()=>db.rpc('admin_set_subscription_plan_version_sales',{p_version_id:version.id,p_sales_enabled:!version.sales_enabled,p_sales_starts_at:version.sales_starts_at,p_sales_ends_at:version.sales_ends_at}),version.sales_enabled?'Price version removed from sale.':'Price version published for sale.');
  }

  return <div className="space-y-6">
    {error&&<p role="alert" className="rounded-xl border border-danger/30 bg-danger/5 p-3 text-sm text-danger">{error}</p>}
    {notice&&<p role="status" className="rounded-xl border border-line bg-champagne/40 p-3 text-sm">{notice}</p>}
    <section className="card space-y-3"><div><h2 className="text-lg font-semibold">Create a subscription plan</h2><p className="text-sm text-muted">No plans are preloaded. Choose an audience and create a catalog entry without activating a price.</p></div>
      <div className="grid gap-3 sm:grid-cols-2"><label className="text-sm">Plan code<input className="input mt-1 w-full" value={planCode} onChange={e=>setPlanCode(e.target.value)} placeholder="independent_starter" maxLength={50}/></label><label className="text-sm">Plan name<input className="input mt-1 w-full" value={planName} onChange={e=>setPlanName(e.target.value)} maxLength={120}/></label><label className="text-sm">Audience<select className="input mt-1 w-full" value={audience} onChange={e=>setAudience(e.target.value)}><option value="independent">Independent professionals</option><option value="salon">Salons</option><option value="both">Both</option></select></label><label className="text-sm sm:col-span-2">Description<textarea className="input mt-1 w-full" rows={2} value={description} onChange={e=>setDescription(e.target.value)} maxLength={1000}/></label></div>
      <button type="button" className="btn" disabled={busy} onClick={createPlan}>Create plan</button>
    </section>
    <section className="card space-y-3"><div><h2 className="text-lg font-semibold">Add a monthly or annual price version</h2><p className="text-sm text-muted">Prices are entered in KES and stored in integer minor units. A new version starts unpublished; publishing is a separate action.</p></div>
      {!plans.length?<p className="text-sm text-muted">Create a plan first.</p>:<div className="grid gap-3 sm:grid-cols-2"><label className="text-sm sm:col-span-2">Plan<select className="input mt-1 w-full" value={versionPlan} onChange={e=>setVersionPlan(e.target.value)}>{plans.map(p=><option key={p.id} value={p.id}>{p.plan_name} · {p.plan_code}</option>)}</select></label><label className="text-sm">Billing interval<select className="input mt-1 w-full" value={interval} onChange={e=>setInterval(e.target.value)}><option value="monthly">Monthly</option><option value="annual">Annual</option></select></label><label className="text-sm">Price (KES)<input className="input mt-1 w-full" type="number" min="0" step="0.01" value={amount} onChange={e=>setAmount(e.target.value)} placeholder="Enter approved price"/></label><label className="text-sm">Trial days<input className="input mt-1 w-full" type="number" min="0" max="90" value={trial} onChange={e=>setTrial(e.target.value)}/></label><div className="flex items-end"><button type="button" className="btn" disabled={busy} onClick={createVersion}>Create unpublished price</button></div></div>}
    </section>
    <section className="card space-y-3"><div><h2 className="text-lg font-semibold">Feature definitions</h2><p className="text-sm text-muted">Create typed entitlement keys, then assign values to unpublished plan versions.</p></div>
      <div className="grid gap-3 sm:grid-cols-2"><label className="text-sm">Feature key<input className="input mt-1 w-full" value={featureKey} onChange={e=>setFeatureKey(e.target.value)} placeholder="booking.monthly_limit"/></label><label className="text-sm">Feature name<input className="input mt-1 w-full" value={featureName} onChange={e=>setFeatureName(e.target.value)} maxLength={120}/></label><label className="text-sm">Value type<select className="input mt-1 w-full" value={featureType} onChange={e=>setFeatureType(e.target.value)}><option value="boolean">Boolean</option><option value="integer">Integer</option><option value="number">Number</option><option value="text">Text</option></select></label><label className="text-sm">Description<input className="input mt-1 w-full" value={featureDescription} onChange={e=>setFeatureDescription(e.target.value)} maxLength={1000}/></label></div>
      <button type="button" className="btn" disabled={busy} onClick={createFeature}>Create feature</button>
      {versions.some(v=>!v.sales_enabled)&&features.length>0&&<div className="mt-4 border-t border-line pt-4"><h3 className="font-semibold">Assign entitlement to a price version</h3><div className="mt-3 grid gap-3 sm:grid-cols-2"><label className="text-sm">Unpublished version<select className="input mt-1 w-full" value={linkVersion} onChange={e=>setLinkVersion(e.target.value)}>{versions.filter(v=>!v.sales_enabled).map(v=><option key={v.id} value={v.id}>{plans.find(p=>p.id===v.plan_id)?.plan_name??'Plan'} · {v.billing_interval} · v{v.version_number}</option>)}</select></label><label className="text-sm">Feature<select className="input mt-1 w-full" value={linkFeature} onChange={e=>setLinkFeature(e.target.value)}>{features.filter(f=>f.active).map(f=><option key={f.id} value={f.id}>{f.feature_name} · {f.value_type}</option>)}</select></label><label className="text-sm">Feature value<input className="input mt-1 w-full" value={featureValue} onChange={e=>setFeatureValue(e.target.value)} placeholder="true, 100, 1.5, or text"/></label><div className="flex items-end"><button type="button" className="btn" disabled={busy} onClick={saveFeature}>Save entitlement</button></div></div></div>}
    </section>
    <section className="space-y-3"><h2 className="text-xl font-semibold">Current catalog</h2>{!plans.length?<p className="card text-sm text-muted">No subscription plans have been created.</p>:plans.map(plan=><article key={plan.id} className="card"><div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="font-semibold">{plan.plan_name}</h3><p className="text-xs text-muted">{plan.plan_code} · {plan.audience}</p></div><button type="button" className="btn-ghost" disabled={busy} onClick={()=>setPlanActive(plan)}>{plan.active?'Deactivate plan':'Activate plan'}</button></div><p className="mt-2 text-sm text-muted">{plan.description}</p><ul className="mt-3 space-y-2">{versions.filter(v=>v.plan_id===plan.id).map(v=><li key={v.id} className="rounded-lg border border-line p-3 text-sm"><div className="flex flex-wrap items-center justify-between gap-2"><span className="capitalize">{v.billing_interval} · {v.currency_code} {(v.amount_minor/100).toLocaleString('en-KE')} · v{v.version_number} · {v.trial_days} trial days</span><span className="flex items-center gap-2"><span className="text-xs text-muted">{v.sales_enabled?'On sale':'Unpublished'}</span><button type="button" className="btn-ghost btn-sm" disabled={busy||!plan.active} onClick={()=>setVersionSales(v)}>{v.sales_enabled?'Stop sale':'Publish'}</button></span></div>{featureLinks.filter(link=>link.plan_version_id===v.id).length>0&&<p className="mt-2 text-xs text-muted">Entitlements: {featureLinks.filter(link=>link.plan_version_id===v.id).map(link=>`${features.find(feature=>feature.id===link.feature_id)?.feature_name??'Feature'} = ${JSON.stringify(link.feature_value)}`).join(' · ')}</p>}</li>)}</ul></article>)}</section>
    <section className="card"><h2 className="font-semibold">Catalog audit history</h2>{events.length?<ul className="mt-3 space-y-2">{events.slice(0,20).map(event=><li key={event.id} className="text-sm"><span className="font-medium">{event.event_type}</span><span className="text-muted"> · {new Intl.DateTimeFormat('en-KE',{dateStyle:'medium',timeStyle:'short',timeZone:'Africa/Nairobi'}).format(new Date(event.created_at))}</span></li>)}</ul>:<p className="mt-2 text-sm text-muted">No catalog changes recorded yet.</p>}</section>
  </div>;
}
