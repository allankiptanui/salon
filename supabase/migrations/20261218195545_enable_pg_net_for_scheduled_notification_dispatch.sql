-- Enable asynchronous HTTP calls for Supabase Cron. The schedule remains disabled until a stable production URL and secret are configured.
create extension if not exists pg_net with schema extensions;
