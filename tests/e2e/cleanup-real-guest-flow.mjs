import { createClient } from '@supabase/supabase-js';
import { readFile } from 'node:fs/promises';

const fixturePath = process.env.E2E_FIXTURE_PATH || '/tmp/lilland-e2e-fixture.json';
const acknowledgement = 'I_CONFIRM_THIS_IS_A_DISPOSABLE_SUPABASE_PROJECT';
if (process.env.E2E_DATABASE_IS_DISPOSABLE !== 'true' ||
    process.env.E2E_DISPOSABLE_PROJECT_ACK !== acknowledgement) {
  throw new Error('Refusing cleanup without explicit disposable-project confirmation.');
}

let fixture;
try {
  fixture = JSON.parse(await readFile(fixturePath, 'utf8'));
} catch (error) {
  if (error?.code === 'ENOENT') {
    console.log('No E2E fixture exists; nothing to clean.');
    process.exit(0);
  }
  throw error;
}

const url = process.env.E2E_SUPABASE_URL;
const key = process.env.E2E_SUPABASE_SERVICE_ROLE_KEY;
const ref = process.env.E2E_SUPABASE_PROJECT_REF;
if (!url || !key || !ref || !new URL(url).hostname.startsWith(ref + '.')) {
  throw new Error('Cleanup target does not match the explicitly selected disposable Supabase project.');
}

const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
const failures = [];
async function remove(label, promise) {
  const result = await promise;
  if (result?.error) failures.push(label + ': ' + result.error.message);
}

if (fixture.appointmentId) {
  await remove('delete appointment', db.from('appointments').delete().eq('id', fixture.appointmentId));
}
// Also find a partially completed guest booking if the test process stopped
// before it could save its appointment ID to the fixture.
if (fixture.customerEmail) {
  const rows = await db.from('appointments').select('id').eq('guest_email', fixture.customerEmail);
  if (rows.error) failures.push('find partially created guest appointments: ' + rows.error.message);
  else if (rows.data.length) {
    await remove('delete partial guest appointments',
      db.from('appointments').delete().in('id', rows.data.map(row => row.id)));
  }
}

// Retire our temporary versions before restoring the versions that were
// published before the run. This preserves the one-published-version index.
if (fixture.policyIds?.length) {
  await remove('retire temporary policy versions',
    db.from('salon_policy_versions').update({ status: 'retired' }).in('id', fixture.policyIds));
  await remove('delete temporary policy versions',
    db.from('salon_policy_versions').delete().in('id', fixture.policyIds));
}
if (fixture.policyTitles?.length) {
  await remove('delete partially-created temporary policies',
    db.from('salon_policy_versions').delete().in('title', fixture.policyTitles));
}
if (fixture.previousPublishedPolicyIds?.length) {
  await remove('restore originally published policy versions',
    db.from('salon_policy_versions').update({ status: 'published' }).in('id', fixture.previousPublishedPolicyIds));
}

// Appointment and policies are removed before auth users because of their
// foreign-key dependencies. Deleting auth users cascades the disposable
// profiles, salon memberships, staff profiles, hours and service links.
if (fixture.serviceId) {
  await remove('delete test service', db.from('salon_services').delete().eq('id', fixture.serviceId));
} else if (fixture.serviceName) {
  await remove('delete partially-created service',
    db.from('salon_services').delete().eq('name', fixture.serviceName));
}

for (const [label, userId] of [
  ['customer', fixture.customerUserId],
  ['stylist', fixture.staffUserId]
]) {
  if (userId) {
    const result = await db.auth.admin.deleteUser(userId);
    if (result.error) failures.push('delete test ' + label + ': ' + result.error.message);
  }
}
// If signup created the customer but the test was interrupted before persisting
// its profile ID, find it by the unique generated email as a final recovery.
if (!fixture.customerUserId && fixture.customerEmail) {
  const profile = await db.from('profiles').select('id').eq('email', fixture.customerEmail).maybeSingle();
  if (profile.error) failures.push('lookup partial test customer: ' + profile.error.message);
  else if (profile.data?.id) {
    const result = await db.auth.admin.deleteUser(profile.data.id);
    if (result.error) failures.push('delete partial test customer: ' + result.error.message);
  }
}
// Recover the stylist too if the process was interrupted between Auth user
// creation and recording its id in the fixture file.
if (!fixture.staffUserId && fixture.staffEmail) {
  const profile = await db.from('profiles').select('id').eq('email', fixture.staffEmail).maybeSingle();
  if (profile.error) failures.push('lookup partial test stylist: ' + profile.error.message);
  else if (profile.data?.id) {
    const result = await db.auth.admin.deleteUser(profile.data.id);
    if (result.error) failures.push('delete partial test stylist: ' + result.error.message);
  }
}
if (fixture.createdAgeCategoryIds?.length) {
  await remove('delete age categories created for this run',
    db.from('salon_age_categories').delete().in('id', fixture.createdAgeCategoryIds));
}

if (failures.length) {
  console.error(failures.join('\n'));
  process.exitCode = 1;
} else {
  console.log('E2E fixture cleanup completed; previously published policy versions were restored.');
}
