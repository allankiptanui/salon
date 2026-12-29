import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const retry = readFileSync('app/api/v1/notifications/retry/route.ts', 'utf8');
const resend = readFileSync('app/api/v1/notifications/resend/status/route.ts', 'utf8');
const dispatch = readFileSync('app/api/v1/notifications/dispatch/route.ts', 'utf8');
const outbox = readFileSync('supabase/migrations/20261218195241_independent_booking_notification_outbox_v1.sql', 'utf8');
const preferences = readFileSync('supabase/migrations/20261218200537_independent_notification_preferences_and_channel_consent_v1.sql', 'utf8');
const reliability = readFileSync('supabase/migrations/20261219210907_independent_notification_worker_reliability_v1.sql', 'utf8');
const resendAtomicity = readFileSync('supabase/migrations/20261229150000_resend_callback_transactional_processing_v1.sql', 'utf8');
const retryAuthorization = readFileSync('supabase/migrations/20261220112614_independent_notification_retry_authorization_v1.sql', 'utf8');
const twilio = readFileSync('app/api/v1/notifications/twilio/status/route.ts', 'utf8');
const operationsPage = readFileSync('app/app/admin/marketplace-notifications/page.tsx', 'utf8');

describe('independent notification delivery operations', () => {
  it('requires active provider-account owner/admin membership for independent retries', () => {
    expect(retry).toContain("z.enum(['user','guest','independent'])");
    expect(retry).toContain("const {data:claimsData}=await supabase.auth.getClaims()");
    expect(retryAuthorization).toContain("p.suspended_at is null");
    expect(retryAuthorization).toContain("p.deleted_at is null");
    expect(retry).toContain("const supabase=await createClient()");
    expect(retry).toContain("if(typeof actorId!=='string')return fail(401");
    expect(retry).toContain("rpc('retry_independent_notification_delivery_job'");
    expect(retryAuthorization).toContain("m.provider_account_id = v_provider_account_id");
    expect(retryAuthorization).toContain("m.user_id = p_actor");
    expect(retryAuthorization).toContain("m.active");
    expect(retryAuthorization).toContain("m.role in ('owner', 'admin')");
    expect(retryAuthorization).toContain("for update");
    expect(retryAuthorization).toContain("for share");
    expect(retryAuthorization).toContain("notification.independent_delivery.retry_requested");
    expect(retryAuthorization).toContain("revoke all on function public.retry_independent_notification_delivery_job(uuid, uuid) from public, anon, authenticated");
    expect(retryAuthorization).toContain("to service_role");
    expect(retryAuthorization).toContain("status in ('failed', 'suppressed')");
    expect(retryAuthorization).toContain("raise exception 'concurrent_update'");
  });

  it('keeps salon and guest retries scoped to the active salon', () => {
    expect(retry).toContain(".eq('salon_id',s.salonId)");
    expect(retry).toContain("from('guest_notification_delivery_jobs')");
    expect(retry).toContain("from('notification_delivery_jobs')");
  });

  it('suppresses independent email after a verified bounce or complaint', () => {
    expect(resend).toContain("rpc('record_resend_webhook_event_v1'");
    expect(resendAtomicity).toContain("insert into public.independent_notification_preferences");
    expect(resendAtomicity).toContain("email_enabled=false");
    expect(resendAtomicity).toContain("status in ('queued','retry')");
    expect(resendAtomicity).toContain("email_suppressions(email,reason,source_event_id,details)");
    expect(preferences).toContain('email_enabled boolean not null default true');
  });

  it('uses the full ten-attempt retry budget declared by the independent outbox', () => {
    expect(outbox).toContain('attempts between 0 and 10');
    expect(outbox).toContain('set status=\'processing\',attempts=j.attempts+1');
    expect(dispatch).toContain('const exhausted=Number(job.attempts)>=10;');
    expect(dispatch).toContain('const exhausted=Number(job.attempts)>=Number(job.max_attempts??5);');
    expect(dispatch).toContain('const retryMinutes=[1,5,15,60,360,720,1440,2880,4320,4320];');
    expect(dispatch).toContain("status:exhausted?'failed':'retry'");
  });

  it('parks expired worker leases for review instead of blindly resending', () => {
    expect(reliability).toContain("where j.status='processing'");
    expect(reliability).toContain("j.locked_at<now()-interval '10 minutes'");
    expect(reliability).toContain("status='failed'");
    expect(reliability).toContain("dispatch_lease_expired_outcome_unknown");
    expect(dispatch).toContain("provider_submission_outcome_unknown");
    expect(dispatch).toContain("outcome.ambiguous");
    expect(dispatch).toContain(".eq('id',job.job_id).eq('status','processing')");
    expect(dispatch).toContain('persistIndependentSubmission');
    expect(dispatch).toContain('first provider acceptance persistence attempt failed');
  });

  it('records deduplicated provider callbacks and replays callbacks received before provider reference persistence', () => {
    expect(reliability).toContain('unique(provider,provider_event_key)');
    expect(reliability).toContain('payload_sha256');
    expect(reliability).toContain('enable row level security');
    expect(resend).toContain("rpc('record_resend_webhook_event_v1'");
    expect(resendAtomicity).toContain("on conflict(provider,provider_event_key) do nothing");
    expect(resendAtomicity).toContain("on conflict(event_id) do nothing");
    expect(resendAtomicity).toContain("payload_sha256");
    expect(resendAtomicity).toContain("provider_reference_not_unique");
    expect(dispatch).toContain("rpc('replay_resend_webhook_events_v1'");
    expect(twilio).toContain('retryLookup=await db.from');
    expect(twilio).toContain("provider:'twilio'");
    expect(twilio).toContain("const eventKey=`${sid}:${status}`;");
    expect(dispatch).toContain('replayPendingIndependentProviderEvents');
    expect(dispatch).toContain(".not('delivery_job_id','is',null)");
    expect(dispatch).toContain("update({delivery_job_id:jobId})");
    expect(dispatch).toContain(".is('processed_at',null)");
  });

  it('does not let late delivery callbacks overwrite terminal independent job states', () => {
    expect(resendAtomicity).toContain("where id=v_job_id and status in ('processing','sent')");
    expect(resendAtomicity).toContain("where id=v_job_id and status in ('processing','sent','queued','retry')");
    expect(twilio).toContain(".in('status',['sent','processing'])");
    expect(dispatch).toContain(".eq('id',job.job_id).eq('status','processing')");
  });

  it('shows callback reconciliation health to platform administrators without exposing message contents', () => {
    expect(operationsPage).toContain("independent_notification_delivery_events");
    expect(operationsPage).toContain("Pending callback reconciliation");
    expect(operationsPage).toContain("Latest 50 callback events");
    expect(operationsPage).toContain("event.delivery_job_id");
    expect(operationsPage).not.toContain("recipient_email");
    expect(operationsPage).not.toContain("recipient_phone");
    expect(operationsPage).not.toContain("body,");
  });

  it('keeps independent jobs private from browser roles', () => {
    expect(outbox).toContain('enable row level security');
    expect(outbox).toContain('revoke all on public.independent_notification_delivery_jobs from anon,authenticated');
    expect(outbox).toContain('grant all on public.independent_notification_delivery_jobs to service_role');
  });
});
