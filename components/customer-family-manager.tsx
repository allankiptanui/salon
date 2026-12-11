'use client';

import { useEffect, useState } from 'react';

type Member = {
  id: string;
  display_name: string;
  date_of_birth: string | null;
  relationship: 'child' | 'dependent' | 'other';
  guardian_consent_at: string;
};

const emptyForm = { displayName: '', dateOfBirth: '', relationship: 'child' as const };
type FormState = { displayName: string; dateOfBirth: string; relationship: 'child' | 'dependent' | 'other' };

export function CustomerFamilyManager({ initialMembers }: { initialMembers: Member[] }) {
  const [members, setMembers] = useState(initialMembers);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => { setMembers(initialMembers); }, [initialMembers]);

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(''); setNotice('');
    if (!editingId && !consent) { setError('Confirm that you are the parent or authorised guardian before adding this profile.'); return; }
    setBusy(true);
    try {
      const response = await fetch('/api/v1/me/family', {
        method: editingId ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          dateOfBirth: form.dateOfBirth || null,
          ...(editingId ? { id: editingId } : { guardianConsent: consent })
        })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) { setError(result.error?.message ?? 'Could not save this family profile.'); return; }
      const saved = result.data as Member;
      setMembers(current => editingId
        ? current.map(member => member.id === saved.id ? saved : member)
        : [...current, saved]);
      setForm(emptyForm); setEditingId(null); setConsent(false);
      setNotice(editingId ? 'Family profile updated.' : 'Family profile added.');
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  function edit(member: Member) {
    setEditingId(member.id);
    setForm({
      displayName: member.display_name,
      dateOfBirth: member.date_of_birth ?? '',
      relationship: member.relationship
    });
    setConsent(false); setError(''); setNotice('');
  }

  async function deactivate(id: string) {
    if (!window.confirm('Remove this family profile from your active list? Existing appointment records will remain unchanged.')) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const response = await fetch('/api/v1/me/family', {
        method: 'DELETE', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) { setError(result.error?.message ?? 'Could not remove this profile.'); return; }
      setMembers(current => current.filter(member => member.id !== id));
      if (editingId === id) { setEditingId(null); setForm(emptyForm); }
      setNotice('Family profile removed from your active list.');
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid max-w-2xl gap-6">
      <section className="card space-y-3">
        <div>
          <h2 className="font-semibold">Saved family profiles</h2>
          <p className="mt-1 text-sm text-muted">Keep the details of children and other dependants so you can select the service recipient when booking. Each person does not need a separate login.</p>
        </div>
        {!members.length ? <p className="rounded-xl border border-line p-3 text-sm text-muted">No family profiles added yet.</p> : (
          <ul className="divide-y divide-line">
            {members.map(member => (
              <li key={member.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div>
                  <p className="font-medium">{member.display_name}</p>
                  <p className="text-xs text-muted">{member.relationship === 'child' ? 'Child' : member.relationship === 'dependent' ? 'Dependent' : 'Other'}{member.date_of_birth ? ` · Date of birth: ${member.date_of_birth}` : ''}</p>
                </div>
                <div className="flex gap-2">
                  <button type="button" className="btn-ghost btn-sm" disabled={busy} onClick={() => edit(member)}>Edit</button>
                  <button type="button" className="btn-ghost btn-sm text-danger" disabled={busy} onClick={() => void deactivate(member.id)}>Remove</button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <form onSubmit={save} className="card space-y-4">
        <h2 className="font-semibold">{editingId ? 'Edit family profile' : 'Add a family member'}</h2>
        <label className="block text-sm">Full name
          <input className="field mt-1" value={form.displayName} onChange={event => setForm(current => ({ ...current, displayName: event.target.value }))} minLength={2} maxLength={80} required />
        </label>
        <label className="block text-sm">Date of birth (optional)
          <input className="field mt-1" type="date" max={new Date().toISOString().slice(0, 10)} value={form.dateOfBirth} onChange={event => setForm(current => ({ ...current, dateOfBirth: event.target.value }))} />
        </label>
        <label className="block text-sm">Relationship
          <select className="field mt-1" value={form.relationship} onChange={event => setForm(current => ({ ...current, relationship: event.target.value as FormState['relationship'] }))}>
            <option value="child">Child</option><option value="dependent">Dependent</option><option value="other">Other</option>
          </select>
        </label>
        {!editingId && <label className="flex items-start gap-2 text-xs text-muted">
          <input type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)} />
          <span>I confirm that I am the parent or authorised guardian and consent to storing these details for salon booking and service administration.</span>
        </label>}
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        {notice && <p role="status" className="text-sm text-ok">{notice}</p>}
        <div className="flex flex-wrap gap-2">
          <button className="btn" disabled={busy}>{busy ? 'Saving…' : editingId ? 'Save changes' : 'Add family member'}</button>
          {editingId && <button type="button" className="btn-ghost" disabled={busy} onClick={() => { setEditingId(null); setForm(emptyForm); setError(''); }}>Cancel edit</button>}
        </div>
      </form>
      <p className="text-xs text-muted">Family details are private to your customer account. Removing a profile deactivates it; historical bookings and their recipient/price snapshots are retained.</p>
    </div>
  );
}
