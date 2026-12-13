-- 0040: versioned salon policy documents and publication history.
begin;
create table if not exists public.salon_policy_versions (
 id uuid primary key default gen_random_uuid(),
 salon_id uuid not null references public.salons(id),
 policy_key text not null check (policy_key in ('booking','deposits','cancellations_refunds','no_show','privacy_notice','data_retention','customer_communications','marketing_consent','tips','staff_hours_overtime','commissions','complaints','promotions_referrals')),
 version integer not null check (version>0),
 title text not null,
 content text not null check (length(content) between 20 and 20000),
 status text not null default 'draft' check (status in ('draft','published','retired')),
 effective_from timestamptz,
 created_by uuid not null references public.profiles(id),
 published_by uuid references public.profiles(id),
 created_at timestamptz not null default now(),
 published_at timestamptz,
 unique(salon_id,policy_key,version)
);
create unique index if not exists salon_policy_one_published_version
 on public.salon_policy_versions(salon_id,policy_key) where status='published';
alter table public.salon_policy_versions enable row level security;
revoke all on public.salon_policy_versions from anon,authenticated;
commit;