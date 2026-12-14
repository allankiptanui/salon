import { createClient } from '@supabase/supabase-js';
import { randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';

const url = process.env.E2E_SUPABASE_URL;
const key = process.env.E2E_SUPABASE_SERVICE_ROLE_KEY;
const projectRef = process.env.E2E_SUPABASE_PROJECT_REF;
const fixturePath = process.env.E2E_FIXTURE_PATH || '/tmp/lilland-e2e-fixture.json';
const acknowledgement = 'I_CONFIRM_THIS_IS_A_DISPOSABLE_SUPABASE_PROJECT';

if (process.env.E2E_DATABASE_IS_DISPOSABLE !== 'true' ||
    process.env.E2E_DISPOSABLE_PROJECT_ACK !== acknowledgement) {
  throw new Error('Refusing to seed without explicit disposable-project confirmation.');
}
if (!url || !key || !projectRef || !new URL(url).hostname.startsWith(projectRef + '.')) {
  throw new Error('Supabase URL, project reference and service-role key must identify the same disposable project.');
}
if (!process.env.E2E_MAILPIT_URL || new URL(process.env.E2E_MAILPIT_URL).hostname !== '127.0.0.1') {
  throw new Error('The E2E mail endpoint must be the local Mailpit service.');
}

const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
const must = (result, label) => {
  if (result.error) throw new Error(label + ': ' + result.error.message);
  return result.data;
};
const fixture = {
  customerEmail: 'guest-' + randomUUID() + '@example.test',
  staffEmail: 'stylist-' + randomUUID() + '@example.test',
  staffUserId: null,
  serviceId: null,
  serviceName: 'E2E Signature Haircut ' + randomUUID().slice(0, 8),
  appointmentId: null,
  policyIds: [],
  policyTitles: [],
  previousPublishedPolicyIds: [],
  createdAgeCategoryIds: []
};
const save = () => writeFile(fixturePath, JSON.stringify(fixture), { mode: 0o600 });
// Persist unique lookup keys before the first DB write so always() cleanup can
// recover even if any later seed operation fails halfway through.
await save();

const salon = must(await db.from('salons').select('id')
  .eq('slug', 'lilland-salon').eq('active', true).single(), 'Find active Lilland salon');
fixture.salonId = salon.id;
const branch = must(await db.from('salon_branches').select('id')
  .eq('salon_id', salon.id).eq('active', true).eq('is_primary', true).single(), 'Find primary branch');
fixture.branchId = branch.id;

// Ensure required age categories exist without overwriting existing salon pricing.
for (const category of [
  { category_key: 'adult', label: 'Adult', min_age: 18, max_age: null },
  { category_key: 'child', label: 'Child', min_age: 0, max_age: 17 }
]) {
  const existing = must(await db.from('salon_age_categories').select('id,active')
    .eq('salon_id', salon.id).eq('category_key', category.category_key).maybeSingle(),
    'Check ' + category.category_key + ' age category');
  if (!existing) {
    const created = must(await db.from('salon_age_categories').insert({
      salon_id: salon.id, ...category, active: true
    }).select('id').single(), 'Create missing ' + category.category_key + ' age category');
    fixture.createdAgeCategoryIds.push(created.id);
    await save();
  } else if (!existing.active) {
    throw new Error('The existing ' + category.category_key + ' age category is inactive; the E2E seeder will not change salon pricing configuration.');
  }
}

const staff = must(await db.auth.admin.createUser({
  email: fixture.staffEmail,
  password: 'E2E-Stylist-Password-9381!',
  email_confirm: true,
  user_metadata: { full_name: 'E2E Stylist' }
}), 'Create disposable stylist').user;
fixture.staffUserId = staff.id;
await save();

must(await db.from('profiles').update({ role: 'staff', full_name: 'E2E Stylist' }).eq('id', staff.id), 'Set disposable stylist role');
must(await db.from('salon_memberships').upsert({
  salon_id: salon.id, user_id: staff.id, role: 'staff', active: true
}, { onConflict: 'salon_id,user_id' }), 'Create stylist membership');
must(await db.from('staff_profiles').upsert({
  user_id: staff.id, salon_id: salon.id, branch_id: branch.id, active: true
}, { onConflict: 'user_id' }), 'Create stylist profile');

const service = must(await db.from('salon_services').insert({
  salon_id: salon.id,
  branch_id: branch.id,
  name: fixture.serviceName,
  description: 'Disposable integration-test service.',
  duration_min: 60,
  price: 2500,
  active: true
}).select('id').single(), 'Create disposable service');
fixture.serviceId = service.id;
await save();

must(await db.from('staff_services').insert({
  salon_id: salon.id, staff_id: staff.id, service_id: service.id
}), 'Link disposable stylist and service');
const hours = Array.from({ length: 7 }, (_, weekday) => ({
  salon_id: salon.id,
  branch_id: branch.id,
  staff_id: staff.id,
  weekday,
  start_time: '08:00',
  end_time: '19:00'
}));
must(await db.from('staff_hours').insert(hours), 'Create disposable stylist working hours');

for (const [policyKey, title, policyContent] of [
  ['booking', 'E2E Booking Terms', 'Disposable integration-test booking terms for automated browser verification.'],
  ['cancellations_refunds', 'E2E Cancellation Terms', 'Disposable integration-test cancellation terms for automated browser verification.']
]) {
  const published = must(await db.from('salon_policy_versions').select('id')
    .eq('salon_id', salon.id).eq('policy_key', policyKey).eq('status', 'published'),
    'Read prior published ' + policyKey + ' versions');
  fixture.previousPublishedPolicyIds.push(...published.map(row => row.id));
  const uniqueTitle = title + ' ' + randomUUID().slice(0, 8);
  fixture.policyTitles.push(uniqueTitle);
  await save();

  // The policy table enforces one published version per key. This temporary
  // replacement is permitted only on the explicitly disposable test project.
  must(await db.from('salon_policy_versions').update({ status: 'retired' })
    .eq('salon_id', salon.id).eq('policy_key', policyKey).eq('status', 'published'),
    'Temporarily retire previous ' + policyKey + ' publication');

  const latest = must(await db.from('salon_policy_versions').select('version')
    .eq('salon_id', salon.id).eq('policy_key', policyKey)
    .order('version', { ascending: false }).limit(1), 'Read ' + policyKey + ' version');
  const row = must(await db.from('salon_policy_versions').insert({
    salon_id: salon.id,
    policy_key: policyKey,
    version: (latest[0]?.version ?? 0) + 1,
    title: uniqueTitle,
    content: policyContent,
    status: 'published',
    effective_from: new Date().toISOString(),
    created_by: staff.id,
    published_by: staff.id,
    published_at: new Date().toISOString()
  }).select('id').single(), 'Publish temporary ' + policyKey + ' version');
  fixture.policyIds.push(row.id);
  await save();
}

const date = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Africa/Nairobi',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit'
}).format(new Date(Date.now() + 72 * 60 * 60 * 1000));
fixture.startsAt = new Date(date + 'T11:00:00+03:00').toISOString();
fixture.idempotencyKey = 'e2e-' + randomUUID().replaceAll('-', '');
await save();
console.log('Prepared disposable guest booking fixture for ' + fixture.customerEmail + ' at ' + fixture.startsAt);
