-- Runs the notification dispatcher every 5 minutes.
-- Before applying, create two Vault secrets:
--   lilland_notification_dispatch_url    https://<site>/api/v1/notifications/dispatch
--   lilland_notification_dispatch_secret same value as NOTIFICATION_DISPATCH_SECRET on the host
-- Configure the email/SMS/WhatsApp providers first: unconfigured channels are marked failed.

do $preflight$
begin
  if (select count(*) from vault.decrypted_secrets
      where name in ('lilland_notification_dispatch_url', 'lilland_notification_dispatch_secret')
        and coalesce(decrypted_secret, '') <> '') <> 2 then
    raise exception 'notification_dispatch_vault_secrets_missing';
  end if;
end;
$preflight$;

-- Start with fresh notifications: suppress queued jobs older than 24 hours.
update public.notification_delivery_jobs
set status = 'suppressed',
    last_error = 'stale_before_scheduler',
    updated_at = now()
where status = 'queued'
  and created_at < now() - interval '24 hours';

select cron.schedule(
  'lilland-notification-dispatch-v1',
  '*/5 * * * *',
  $job$
    select net.http_post(
      url := (select decrypted_secret from vault.decrypted_secrets
              where name = 'lilland_notification_dispatch_url'),
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets
                                       where name = 'lilland_notification_dispatch_secret')
      ),
      body := '{}'::jsonb,
      timeout_milliseconds := 60000
    );
  $job$
);
