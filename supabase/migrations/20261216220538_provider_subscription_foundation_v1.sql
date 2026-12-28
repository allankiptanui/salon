
create table public.subscription_plans (
 id uuid primary key default gen_random_uuid(),
 plan_code text not null unique check (plan_code ~ '^[a-z][a-z0-9_]{1,49}$'),
 plan_name text not null check (length(btrim(plan_name)) between 1 and 120),
 audience text not null check (audience in ('salon','independent','both')),
 description text, active boolean not null default true,
 sort_order integer not null default 100,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create table public.subscription_features (
 id uuid primary key default gen_random_uuid(),
 feature_key text not null unique check (feature_key ~ '^[a-z][a-z0-9_.]{1,99}$'),
 feature_name text not null check (length(btrim(feature_name)) between 1 and 120),
 value_type text not null check (value_type in ('boolean','integer','number','text')),
 description text, active boolean not null default true,
 created_at timestamptz not null default now()
);
create table public.subscription_plan_versions (
 id uuid primary key default gen_random_uuid(),
 plan_id uuid not null references public.subscription_plans(id) on delete restrict,
 version_number integer not null check (version_number > 0),
 billing_interval text not null check (billing_interval in ('monthly','annual')),
 currency_code text not null check (currency_code ~ '^[A-Z]{3}$'),
 amount_minor bigint not null check (amount_minor >= 0),
 trial_days integer not null default 0 check (trial_days between 0 and 90),
 sales_starts_at timestamptz not null default now(),
 sales_ends_at timestamptz,
 sales_enabled boolean not null default true,
 created_at timestamptz not null default now(),
 unique(plan_id, version_number, billing_interval),
 check (sales_ends_at is null or sales_ends_at > sales_starts_at)
);
create index subscription_plan_versions_catalog_idx on public.subscription_plan_versions(plan_id,billing_interval,sales_enabled,sales_starts_at desc);
create table public.subscription_plan_version_features (
 id uuid primary key default gen_random_uuid(),
 plan_version_id uuid not null references public.subscription_plan_versions(id) on delete restrict,
 feature_id uuid not null references public.subscription_features(id) on delete restrict,
 feature_value jsonb not null, created_at timestamptz not null default now(),
 unique(plan_version_id,feature_id)
);
create table public.provider_subscriptions (
 id uuid primary key default gen_random_uuid(),
 provider_account_id uuid not null references public.provider_accounts(id) on delete restrict,
 plan_version_id uuid not null references public.subscription_plan_versions(id) on delete restrict,
 status text not null check (status in ('pending','trialing','active','past_due','grace_period','incomplete','cancelled','expired')),
 billing_interval text not null check (billing_interval in ('monthly','annual')),
 currency_code text not null check (currency_code ~ '^[A-Z]{3}$'),
 amount_minor bigint not null check (amount_minor >= 0),
 started_at timestamptz, current_period_start timestamptz, current_period_end timestamptz,
 trial_ends_at timestamptz, grace_ends_at timestamptz,
 cancel_at_period_end boolean not null default false, cancelled_at timestamptz, ended_at timestamptz,
 created_by uuid references public.profiles(id) on delete set null,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 unique(id,provider_account_id),
 check (current_period_end is null or current_period_start is null or current_period_end > current_period_start),
 check (grace_ends_at is null or current_period_end is null or grace_ends_at >= current_period_end)
);
create unique index provider_subscriptions_one_current_per_account_idx on public.provider_subscriptions(provider_account_id) where status in ('pending','trialing','active','past_due','grace_period','incomplete');
create index provider_subscriptions_account_status_idx on public.provider_subscriptions(provider_account_id,status,created_at desc);
create table public.provider_subscription_entitlements (
 id uuid primary key default gen_random_uuid(), subscription_id uuid not null, provider_account_id uuid not null,
 feature_key text not null, feature_value jsonb not null, effective_from timestamptz not null default now(), effective_until timestamptz,
 created_at timestamptz not null default now(),
 foreign key(subscription_id,provider_account_id) references public.provider_subscriptions(id,provider_account_id) on delete restrict,
 unique(subscription_id,feature_key), check(effective_until is null or effective_until > effective_from)
);
create index provider_subscription_entitlements_account_idx on public.provider_subscription_entitlements(provider_account_id,feature_key);
create table public.subscription_invoices (
 id uuid primary key default gen_random_uuid(), invoice_number text not null unique,
 provider_account_id uuid not null, subscription_id uuid not null,
 status text not null default 'draft' check(status in ('draft','open','paid','void','uncollectible')),
 currency_code text not null check(currency_code ~ '^[A-Z]{3}$'),
 subtotal_minor bigint not null default 0 check(subtotal_minor >= 0), tax_minor bigint not null default 0 check(tax_minor >= 0),
 total_minor bigint not null default 0 check(total_minor >= 0), period_start timestamptz, period_end timestamptz,
 issued_at timestamptz, due_at timestamptz, paid_at timestamptz,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(id,provider_account_id),
 foreign key(subscription_id,provider_account_id) references public.provider_subscriptions(id,provider_account_id) on delete restrict,
 check(total_minor = subtotal_minor + tax_minor), check(period_end is null or period_start is null or period_end > period_start)
);
create index subscription_invoices_account_created_idx on public.subscription_invoices(provider_account_id,created_at desc);
create table public.subscription_invoice_lines (
 id uuid primary key default gen_random_uuid(), invoice_id uuid not null, provider_account_id uuid not null,
 description text not null check(length(btrim(description)) between 1 and 240),
 quantity numeric(14,4) not null default 1 check(quantity > 0),
 unit_amount_minor bigint not null check(unit_amount_minor >= 0), line_total_minor bigint not null check(line_total_minor >= 0),
 line_metadata jsonb not null default '{}'::jsonb check(jsonb_typeof(line_metadata)='object'),
 created_at timestamptz not null default now(),
 foreign key(invoice_id,provider_account_id) references public.subscription_invoices(id,provider_account_id) on delete restrict
);
create index subscription_invoice_lines_invoice_idx on public.subscription_invoice_lines(invoice_id);
create table public.subscription_payments (
 id uuid primary key default gen_random_uuid(), provider_account_id uuid not null, invoice_id uuid not null,
 payment_provider text not null check(payment_provider in ('manual','mpesa','card','bank_transfer','wallet')),
 provider_reference text, idempotency_key text not null check(length(btrim(idempotency_key)) between 8 and 160),
 amount_minor bigint not null check(amount_minor > 0), currency_code text not null check(currency_code ~ '^[A-Z]{3}$'),
 status text not null default 'pending' check(status in ('pending','succeeded','failed','refunded','partially_refunded')),
 initiated_at timestamptz not null default now(), completed_at timestamptz,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 unique(id,provider_account_id), unique(provider_account_id,idempotency_key),
 foreign key(invoice_id,provider_account_id) references public.subscription_invoices(id,provider_account_id) on delete restrict
);
create unique index subscription_payments_provider_reference_idx on public.subscription_payments(payment_provider,provider_reference) where provider_reference is not null;
create index subscription_payments_account_created_idx on public.subscription_payments(provider_account_id,created_at desc);
create table public.subscription_usage (
 id uuid primary key default gen_random_uuid(), provider_account_id uuid not null, subscription_id uuid not null, feature_key text not null,
 period_start timestamptz not null, period_end timestamptz not null,
 used_value numeric(20,4) not null default 0 check(used_value >= 0), limit_snapshot numeric(20,4),
 updated_at timestamptz not null default now(),
 foreign key(subscription_id,provider_account_id) references public.provider_subscriptions(id,provider_account_id) on delete restrict,
 unique(subscription_id,feature_key,period_start), check(period_end > period_start), check(limit_snapshot is null or limit_snapshot >= 0)
);
create index subscription_usage_account_idx on public.subscription_usage(provider_account_id,period_start desc);
create table public.subscription_events (
 id bigint generated always as identity primary key, provider_account_id uuid not null, subscription_id uuid,
 actor_user_id uuid references public.profiles(id) on delete restrict,
 event_type text not null check(length(btrim(event_type)) between 3 and 100),
 event_data jsonb not null default '{}'::jsonb check(jsonb_typeof(event_data)='object'), created_at timestamptz not null default now(),
 foreign key(subscription_id,provider_account_id) references public.provider_subscriptions(id,provider_account_id) on delete restrict
);
create index subscription_events_account_created_idx on public.subscription_events(provider_account_id,created_at desc);
create table public.subscription_payment_events (
 id bigint generated always as identity primary key, payment_id uuid not null, provider_account_id uuid not null,
 event_type text not null check(length(btrim(event_type)) between 3 and 100),
 event_data jsonb not null default '{}'::jsonb check(jsonb_typeof(event_data)='object'), created_at timestamptz not null default now(),
 foreign key(payment_id,provider_account_id) references public.subscription_payments(id,provider_account_id) on delete restrict
);
create index subscription_payment_events_payment_idx on public.subscription_payment_events(payment_id,created_at);

create or replace function public.provider_account_can_manage_billing(p_provider_account_id uuid)
returns boolean language sql stable security definer set search_path=pg_catalog,public,auth
as $$
 select exists(select 1 from public.provider_accounts pa where pa.id=p_provider_account_id and (
  (pa.provider_type='salon' and exists(select 1 from public.salon_memberships sm join public.profiles p on p.id=sm.user_id where sm.salon_id=pa.salon_id and sm.user_id=(select auth.uid()) and sm.active and sm.role in ('owner','admin') and p.suspended_at is null and p.deleted_at is null))
  or (pa.provider_type='independent' and exists(select 1 from public.provider_account_memberships pam join public.profiles p on p.id=pam.user_id where pam.provider_account_id=pa.id and pam.user_id=(select auth.uid()) and pam.active and pam.role in ('owner','admin') and p.suspended_at is null and p.deleted_at is null))
 ));
$$;

create or replace function public.subscription_validate_feature_value()
returns trigger language plpgsql set search_path=pg_catalog,public
as $$ declare v_type text; v_value text; begin
 select value_type into v_type from public.subscription_features where id=new.feature_id;
 if not found then raise exception 'subscription_feature_not_found'; end if;
 v_value:=new.feature_value #>> '{}';
 if (v_type='boolean' and jsonb_typeof(new.feature_value)<>'boolean')
 or (v_type='integer' and (jsonb_typeof(new.feature_value)<>'number' or v_value !~ '^-?[0-9]+$'))
 or (v_type='number' and jsonb_typeof(new.feature_value)<>'number')
 or (v_type='text' and jsonb_typeof(new.feature_value)<>'string') then
  raise exception 'subscription_feature_value_type_invalid';
 end if;
 return new;
end; $$;
create trigger subscription_plan_feature_value_guard before insert or update on public.subscription_plan_version_features for each row execute function public.subscription_validate_feature_value();

create or replace function public.subscription_plan_version_guard()
returns trigger language plpgsql set search_path=pg_catalog,public as $$ begin
 if tg_op='DELETE' then raise exception 'subscription_plan_versions_cannot_be_deleted'; end if;
 if new.plan_id is distinct from old.plan_id or new.version_number is distinct from old.version_number
 or new.billing_interval is distinct from old.billing_interval or new.currency_code is distinct from old.currency_code
 or new.amount_minor is distinct from old.amount_minor or new.trial_days is distinct from old.trial_days
 or new.sales_starts_at is distinct from old.sales_starts_at or new.created_at is distinct from old.created_at then
  raise exception 'subscription_plan_version_pricing_is_immutable';
 end if;
 if old.sales_ends_at is not null and new.sales_ends_at is distinct from old.sales_ends_at then raise exception 'subscription_plan_version_sales_end_is_final'; end if;
 if new.sales_ends_at is not null and new.sales_ends_at<=new.sales_starts_at then raise exception 'subscription_plan_version_sales_window_invalid'; end if;
 return new;
end; $$;
create trigger subscription_plan_version_immutable_guard before update or delete on public.subscription_plan_versions for each row execute function public.subscription_plan_version_guard();

create or replace function public.subscription_plan_features_guard()
returns trigger language plpgsql set search_path=pg_catalog,public as $$ declare v_plan_version_id uuid; begin
 v_plan_version_id:=case when tg_op='DELETE' then old.plan_version_id else new.plan_version_id end;
 if exists(select 1 from public.provider_subscriptions ps where ps.plan_version_id=v_plan_version_id) then raise exception 'subscription_plan_features_locked_after_first_subscription'; end if;
 if tg_op='DELETE' then return old; end if; return new;
end; $$;
create trigger subscription_plan_features_immutable_after_use before update or delete on public.subscription_plan_version_features for each row execute function public.subscription_plan_features_guard();

create or replace function public.subscription_validate_provider_plan()
returns trigger language plpgsql security definer set search_path=pg_catalog,public
as $$ declare v_provider_type text; v_audience text; v_currency text; v_amount bigint; v_interval text; begin
 select pa.provider_type,sp.audience,pv.currency_code,pv.amount_minor,pv.billing_interval into v_provider_type,v_audience,v_currency,v_amount,v_interval
 from public.provider_accounts pa join public.subscription_plan_versions pv on pv.id=new.plan_version_id join public.subscription_plans sp on sp.id=pv.plan_id
 where pa.id=new.provider_account_id and sp.active and pv.sales_enabled and pv.sales_starts_at<=now() and (pv.sales_ends_at is null or pv.sales_ends_at>now());
 if not found then raise exception 'subscription_provider_or_plan_unavailable'; end if;
 if v_audience<>'both' and v_audience<>v_provider_type then raise exception 'subscription_plan_provider_type_mismatch'; end if;
 new.billing_interval:=v_interval; new.currency_code:=v_currency; new.amount_minor:=v_amount; return new;
end; $$;
create trigger provider_subscription_plan_guard before insert or update of provider_account_id,plan_version_id on public.provider_subscriptions for each row execute function public.subscription_validate_provider_plan();

create or replace function public.subscription_events_immutable()
returns trigger language plpgsql set search_path=pg_catalog,public as $$ begin raise exception 'subscription_events_are_append_only'; end; $$;
create trigger subscription_events_no_update_delete before update or delete on public.subscription_events for each row execute function public.subscription_events_immutable();
create trigger subscription_payment_events_no_update_delete before update or delete on public.subscription_payment_events for each row execute function public.subscription_events_immutable();
create trigger subscription_invoice_lines_no_update_delete before update or delete on public.subscription_invoice_lines for each row execute function public.subscription_events_immutable();

alter table public.subscription_plans enable row level security;
alter table public.subscription_features enable row level security;
alter table public.subscription_plan_versions enable row level security;
alter table public.subscription_plan_version_features enable row level security;
alter table public.provider_subscriptions enable row level security;
alter table public.provider_subscription_entitlements enable row level security;
alter table public.subscription_invoices enable row level security;
alter table public.subscription_invoice_lines enable row level security;
alter table public.subscription_payments enable row level security;
alter table public.subscription_usage enable row level security;
alter table public.subscription_events enable row level security;
alter table public.subscription_payment_events enable row level security;

revoke all on public.subscription_plans,public.subscription_features,public.subscription_plan_versions,public.subscription_plan_version_features,public.provider_subscriptions,public.provider_subscription_entitlements,public.subscription_invoices,public.subscription_invoice_lines,public.subscription_payments,public.subscription_usage,public.subscription_events,public.subscription_payment_events from anon,authenticated;
grant select on public.subscription_plans,public.subscription_features,public.subscription_plan_versions,public.subscription_plan_version_features to anon,authenticated;
grant select on public.provider_subscriptions,public.provider_subscription_entitlements,public.subscription_invoices,public.subscription_invoice_lines,public.subscription_payments,public.subscription_usage,public.subscription_events,public.subscription_payment_events to authenticated;
grant all on public.subscription_plans,public.subscription_features,public.subscription_plan_versions,public.subscription_plan_version_features,public.provider_subscriptions,public.provider_subscription_entitlements,public.subscription_invoices,public.subscription_invoice_lines,public.subscription_payments,public.subscription_usage,public.subscription_events,public.subscription_payment_events to service_role;

create policy subscription_plans_public_catalog on public.subscription_plans for select to anon,authenticated using(active);
create policy subscription_features_public_catalog on public.subscription_features for select to anon,authenticated using(active);
create policy subscription_plan_versions_public_catalog on public.subscription_plan_versions for select to anon,authenticated using(sales_enabled and sales_starts_at<=now() and (sales_ends_at is null or sales_ends_at>now()) and exists(select 1 from public.subscription_plans p where p.id=plan_id and p.active));
create policy subscription_plan_version_features_public_catalog on public.subscription_plan_version_features for select to anon,authenticated using(exists(select 1 from public.subscription_plan_versions pv join public.subscription_plans p on p.id=pv.plan_id where pv.id=plan_version_id and pv.sales_enabled and p.active and pv.sales_starts_at<=now() and (pv.sales_ends_at is null or pv.sales_ends_at>now())));
create policy provider_subscriptions_billing_admin_read on public.provider_subscriptions for select to authenticated using(public.provider_account_can_manage_billing(provider_account_id));
create policy provider_subscription_entitlements_billing_admin_read on public.provider_subscription_entitlements for select to authenticated using(public.provider_account_can_manage_billing(provider_account_id));
create policy subscription_invoices_billing_admin_read on public.subscription_invoices for select to authenticated using(public.provider_account_can_manage_billing(provider_account_id));
create policy subscription_invoice_lines_billing_admin_read on public.subscription_invoice_lines for select to authenticated using(public.provider_account_can_manage_billing(provider_account_id));
create policy subscription_payments_billing_admin_read on public.subscription_payments for select to authenticated using(public.provider_account_can_manage_billing(provider_account_id));
create policy subscription_usage_billing_admin_read on public.subscription_usage for select to authenticated using(public.provider_account_can_manage_billing(provider_account_id));
create policy subscription_events_billing_admin_read on public.subscription_events for select to authenticated using(public.provider_account_can_manage_billing(provider_account_id));
create policy subscription_payment_events_billing_admin_read on public.subscription_payment_events for select to authenticated using(public.provider_account_can_manage_billing(provider_account_id));
revoke all on function public.provider_account_can_manage_billing(uuid) from public,anon;
grant execute on function public.provider_account_can_manage_billing(uuid) to authenticated,service_role;
