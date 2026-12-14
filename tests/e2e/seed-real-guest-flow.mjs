import { createClient } from '@supabase/supabase-js';
import { randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';

const url = process.env.E2E_SUPABASE_URL;
const key = process.env.E2E_SUPABASE_SERVICE_ROLE_KEY;
const projectRef = process.env.E2E_SUPABASE_PROJECT_REF;
if (process.env.E2E_DATABASE_IS_DISPOSABLE !== 'true') throw new Error('Refusing to seed: set E2E_DATABASE_IS_DISPOSABLE=true only for a disposable test project.');
if (!url || !key || !projectRef || !url.includes(projectRef)) throw new Error('E2E Supabase URL, project ref and service-role key are required and must identify the same project.');
if (!process.env.E2E_MAILPIT_URL) throw new Error('E2E_MAILPIT_URL is required.');
const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
const must = (result, label) => { if (result.error) throw new Error(label + ': ' + result.error.message); return result.data; };

const salon = must(await db.from('salons').select('id').eq('slug', 'lilland-salon').eq('active', true).single(), 'Find test salon');
const branch = must(await db.from('salon_branches').select('id').eq('salon_id', salon.id).eq('active', true).eq('is_primary', true).single(), 'Find primary test branch');
const staffEmail = 'stylist-' + randomUUID() + '@example.test';
const customerEmail = 'guest-' + randomUUID() + '@example.test';
const staffUser = must(await db.auth.admin.createUser({
  email: staffEmail, password: 'E2E-Stylist-Password-9381!', email_confirm: true,
  user_metadata: { full_name: 'E2E Stylist' }
}), 'Create test stylist').user;
must(await db.from('profiles').update({ role: 'staff', full_name: 'E2E Stylist' }).eq('id', staffUser.id), 'Promote test stylist');
must(await db.from('salon_memberships').upsert({ salon_id: salon.id, user_id: staffUser.id, role: 'staff', active: true }, { onConflict: 'salon_id,user_id' }), 'Create stylist membership');
must(await db.from('staff_profiles').upsert({ user_id: staffUser.id, salon_id: salon.id, branch_id: branch.id, active: true }, { onConflict: 'user_id' }), 'Create staff profile');

const service = must(await db.from('salon_services').insert({
  salon_id: salon.id, name: 'E2E Signature Haircut ' + randomUUID().slice(0, 8),
  description: 'Disposable integration-test service.', duration_min: 60, price: 2500, active: true
}).select('id').single(), 'Create test service');
must(await db.from('staff_services').insert({ salon_id: salon.id, staff_id: staffUser.id, service_id: service.id }), 'Link stylist to service');
await db.from('staff_hours').delete().eq('salon_id', salon.id).eq('staff_id', staffUser.id);
const hours = Array.from({ length: 7 }, (_, weekday) => ({
  salon_id: salon.id, branch_id: branch.id, staff_id: staffUser.id,
  weekday, start_time: '08:00', end_time: '19:00'
}));
must(await db.from('staff_hours').insert(hours), 'Create test stylist hours');

const adult = must(await db.from('salon_age_categories').upsert({
  salon_id: salon.id, category_key: 'adult', label: 'Adult', min_age: 18, max_age: null, active: true
}, { onConflict: 'salon_id,category_key' }).select('id').single(), 'Ensure adult pricing category');
must(await db.from('salon_age_categories').upsert({
  salon_id: salon.id, category_key: 'child', label: 'Child', min_age: 0, max_age: 17, active: true
}, { onConflict: 'salon_id,category_key' }), 'Ensure child pricing category');

const policyIds = [];
for (const [policyKey, title, content] of [
  ['booking', 'E2E Booking Terms', 'Disposable test policy: appointment booking terms for automated browser verification.'],
  ['cancellations_refunds', 'E2E Cancellation Terms', 'Disposable test policy: cancellation and refund terms for automated browser verification.']
]) {
  must(await db.from('salon_policy_versions').update({ status: 'retired' })
    .eq('salon_id', salon.id).eq('policy_key', policyKey).eq('status', 'published'), 'Retire existing published test policy ' + policyKey);
  const latest = must(await db.from('salon_policy_versions').select('version')
    .eq('salon_id', salon.id).eq('policy_key', policyKey).order('version', { ascending: false }).limit(1), 'Read policy version');
  const row = must(await db.from('salon_policy_versions').insert({
    salon_id: salon.id, policy_key: policyKey, version: (latest[0]?.version ?? 0) + 1,
    title, content, status: 'published', effective_from: new Date().toISOString(),
    created_by: staffUser.id, published_by: staffUser.id, published_at: new Date().toISOString()
  }).select('id').single(), 'Publish disposable test policy ' + policyKey);
  policyIds.push(row.id);
}

const localDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Africa/Nairobi', year: 'numeric', month: '2-digit', day: '2-digit'
}).format(new Date(Date.now() + 48 * 60 * 60 * 1000));
const startsAt = new Date(localDate + 'T11:00:00+03:00');
const fixture = {
  salonId: salon.id, branchId: branch.id, staffId: staffUser.id, serviceId: service.id,
  staffEmail, customerEmail, policyIds, startsAt: startsAt.toISOString(),
  idempotencyKey: 'e2e-' + randomUUID().replaceAll('-', '')
};
const fixturePath = process.env.E2E_FIXTURE_PATH || '/tmp/lilland-e2e-fixture.json';
await writeFile(fixturePath, JSON.stringify(fixture), { mode: 0o600 });
console.log('Prepared disposable guest booking fixture for ' + customerEmail + ' at ' + startsAt.toISOString());
