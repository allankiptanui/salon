'use client';

import { useState, type FormEvent } from 'react';

type Category = { id: string; category_key: string; label: string; min_age: number; max_age: number | null; active: boolean };
type Service = { id: string; name: string; branch_id: string | null };
type Branch = { id: string; name: string };
type Variant = { id: string; branch_id: string | null; service_id: string; age_category_id: string; price: number; effective_from: string; effective_to: string | null; active: boolean };

export function AdminAgePricing({ categories, services, branches, variants }: { categories: Category[]; services: Service[]; branches: Branch[]; variants: Variant[] }) {
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [key,setKey]=useState('');
  const [label,setLabel]=useState('');
  const [minAge,setMinAge]=useState('0');
  const [maxAge,setMaxAge]=useState('');
  const [serviceId,setServiceId]=useState(services[0]?.id??'');
  const [categoryId,setCategoryId]=useState(categories[0]?.id??'');
  const [branchId,setBranchId]=useState('');
  const [price,setPrice]=useState('');
  const [from,setFrom]=useState(new Date().toISOString().slice(0,10));
  const [to,setTo]=useState('');

  async function save(payload: unknown) {
    setBusy(true);setError('');setNotice('');
    try {
      const response=await fetch('/api/v1/admin/age-pricing',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
      const result=await response.json().catch(()=>({}));
      if(!response.ok){setError(result.error?.message??'Could not save pricing configuration.');return;}
      setNotice('Configuration saved. Refresh the page to see the updated values.');
      window.location.reload();
    } catch {setError('Network error. Please retry.');}
    finally {setBusy(false);}
  }
  async function addCategory(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    await save({kind:'category',key,label,minAge:Number(minAge),maxAge:maxAge===''?null:Number(maxAge),active:true});
  }
  async function addPrice(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    await save({kind:'price',branchId:branchId||null,serviceId,categoryId,price:Number(price),effectiveFrom:from,effectiveTo:to||null,active:true});
  }
  return <div className="space-y-6">
    {error&&<p role="alert" className="rounded-xl bg-danger/10 p-3 text-sm text-danger">{error}</p>}
    {notice&&<p role="status" className="rounded-xl bg-ok/10 p-3 text-sm text-ok">{notice}</p>}
    <section className="card space-y-3">
      <div><h2 className="font-semibold">Age categories</h2><p className="text-sm text-muted">Set non-overlapping age bands. Age boundaries are inclusive. For example, Child 0–12 and Adult 13+ are possible settings, not enforced defaults.</p></div>
      {categories.length? <div className="space-y-2">{categories.map((item)=><div key={item.id} className="flex flex-wrap justify-between gap-2 rounded-lg border border-line p-3 text-sm"><span className="font-medium">{item.label} · {item.category_key}</span><span className="text-muted">{item.min_age}–{item.max_age??'+'} years · {item.active?'Active':'Inactive'}</span></div>)}</div>:<p className="text-sm text-muted">No age categories are configured yet. Configure at least one child and one adult category before enabling public check-in.</p>}
      <form onSubmit={addCategory} className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm">Category type<select className="field mt-1" value={key} onChange={e=>setKey(e.target.value)} required><option value="">Choose type</option><option value="child">Child</option><option value="teen">Teen</option><option value="adult">Adult</option></select></label>
        <label className="text-sm">Display label<input className="field mt-1" value={label} onChange={e=>setLabel(e.target.value)} placeholder="Child" required maxLength={50}/></label>
        <label className="text-sm">Minimum age<input className="field mt-1" type="number" min="0" max="120" value={minAge} onChange={e=>setMinAge(e.target.value)} required/></label>
        <label className="text-sm">Maximum age (blank means no upper limit)<input className="field mt-1" type="number" min="0" max="120" value={maxAge} onChange={e=>setMaxAge(e.target.value)}/></label>
        <button className="btn sm:col-span-2" disabled={busy}>Add age category</button>
      </form>
    </section>
    <section className="card space-y-3">
      <div><h2 className="font-semibold">Service prices by age</h2><p className="text-sm text-muted">Branch-specific prices override salon-wide prices. Existing base service price is used only for the adult category; child check-in is blocked until a child price is configured.</p></div>
      {variants.length? <div className="overflow-x-auto"><table className="table-clean"><thead><tr><th>Service</th><th>Age category</th><th>Branch</th><th>Price</th><th>Effective</th><th>Status</th></tr></thead><tbody>{variants.map((item)=><tr key={item.id}><td>{services.find(s=>s.id===item.service_id)?.name??'Service'}</td><td>{categories.find(c=>c.id===item.age_category_id)?.label??'Category'}</td><td>{branches.find(b=>b.id===item.branch_id)?.name??'All branches'}</td><td>KES {item.price.toLocaleString()}</td><td>{item.effective_from} – {item.effective_to??'open'}</td><td>{item.active?'Active':'Inactive'}</td></tr>)}</tbody></table></div>:<p className="text-sm text-muted">No age-based service prices configured.</p>}
      <form onSubmit={addPrice} className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm">Service<select className="field mt-1" value={serviceId} onChange={e=>setServiceId(e.target.value)} required>{services.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
        <label className="text-sm">Age category<select className="field mt-1" value={categoryId} onChange={e=>setCategoryId(e.target.value)} required>{categories.filter(c=>c.active).map(c=><option key={c.id} value={c.id}>{c.label}</option>)}</select></label>
        <label className="text-sm">Branch<select className="field mt-1" value={branchId} onChange={e=>setBranchId(e.target.value)}><option value="">All branches</option>{branches.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
        <label className="text-sm">Price (KES)<input className="field mt-1" type="number" min="0" max="1000000" value={price} onChange={e=>setPrice(e.target.value)} required/></label>
        <label className="text-sm">Effective from<input className="field mt-1" type="date" value={from} onChange={e=>setFrom(e.target.value)} required/></label>
        <label className="text-sm">Effective to (optional)<input className="field mt-1" type="date" value={to} onChange={e=>setTo(e.target.value)}/></label>
        <button className="btn sm:col-span-2" disabled={busy||!services.length||!categories.some(c=>c.active)}>Save service price</button>
      </form>
    </section>
  </div>;
}
