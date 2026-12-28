create or replace function public.subscription_plan_features_guard()
returns trigger language plpgsql set search_path=pg_catalog,public as $$
begin
 if tg_op='DELETE' then
  if exists(select 1 from public.provider_subscriptions ps where ps.plan_version_id=old.plan_version_id) then raise exception 'subscription_plan_features_locked_after_first_subscription'; end if;
  return old;
 end if;
 if exists(select 1 from public.provider_subscriptions ps where ps.plan_version_id in (old.plan_version_id,new.plan_version_id)) then
  raise exception 'subscription_plan_features_locked_after_first_subscription';
 end if;
 return new;
end;
$$;

create or replace function public.subscription_feature_definition_guard()
returns trigger language plpgsql set search_path=pg_catalog,public as $$
begin
 if tg_op='DELETE' then
  if exists(select 1 from public.subscription_plan_version_features pvf where pvf.feature_id=old.id) then raise exception 'subscription_feature_in_use'; end if;
  return old;
 end if;
 if (new.feature_key is distinct from old.feature_key or new.value_type is distinct from old.value_type)
 and exists(select 1 from public.subscription_plan_version_features pvf where pvf.feature_id=old.id) then
  raise exception 'subscription_feature_contract_is_immutable_after_use';
 end if;
 return new;
end;
$$;
create trigger subscription_feature_definition_guard_trg
before update or delete on public.subscription_features
for each row execute function public.subscription_feature_definition_guard();

create or replace function public.subscription_plan_identity_guard()
returns trigger language plpgsql set search_path=pg_catalog,public as $$
begin
 if (new.plan_code is distinct from old.plan_code or new.audience is distinct from old.audience)
 and exists(select 1 from public.subscription_plan_versions pv where pv.plan_id=old.id) then
  raise exception 'subscription_plan_identity_is_immutable_after_versioning';
 end if;
 return new;
end;
$$;
create trigger subscription_plan_identity_guard_trg
before update on public.subscription_plans
for each row execute function public.subscription_plan_identity_guard();

create or replace function public.subscription_validate_provider_plan()
returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_provider_type text; v_provider_status text; v_audience text; v_currency text; v_amount bigint; v_interval text;
begin
 select pa.provider_type,pa.status,sp.audience,pv.currency_code,pv.amount_minor,pv.billing_interval
 into v_provider_type,v_provider_status,v_audience,v_currency,v_amount,v_interval
 from public.provider_accounts pa join public.subscription_plan_versions pv on pv.id=new.plan_version_id
 join public.subscription_plans sp on sp.id=pv.plan_id
 where pa.id=new.provider_account_id and sp.active and pv.sales_enabled
 and pv.sales_starts_at<=now() and (pv.sales_ends_at is null or pv.sales_ends_at>now());
 if not found or v_provider_status<>'active' then raise exception 'subscription_provider_or_plan_unavailable'; end if;
 if v_audience<>'both' and v_audience<>v_provider_type then raise exception 'subscription_plan_provider_type_mismatch'; end if;
 new.billing_interval:=v_interval; new.currency_code:=v_currency; new.amount_minor:=v_amount;
 return new;
end;
$$;

create or replace function public.subscription_invoice_guard()
returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_currency text;
begin
 select ps.currency_code into v_currency from public.provider_subscriptions ps
 where ps.id=new.subscription_id and ps.provider_account_id=new.provider_account_id;
 if not found then raise exception 'subscription_invoice_subscription_mismatch'; end if;
 new.currency_code:=v_currency; return new;
end;
$$;
create trigger subscription_invoice_currency_guard
before insert or update of subscription_id,provider_account_id,currency_code
on public.subscription_invoices for each row execute function public.subscription_invoice_guard();

create or replace function public.subscription_payment_invoice_guard()
returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_currency text; v_invoice_status text;
begin
 select i.currency_code,i.status into v_currency,v_invoice_status from public.subscription_invoices i
 where i.id=new.invoice_id and i.provider_account_id=new.provider_account_id;
 if not found or v_invoice_status<>'open' then raise exception 'subscription_payment_requires_open_invoice'; end if;
 new.currency_code:=v_currency; return new;
end;
$$;
create trigger subscription_payment_invoice_guard_trg
before insert or update of invoice_id,provider_account_id,currency_code
on public.subscription_payments for each row execute function public.subscription_payment_invoice_guard();

create or replace function public.subscription_invoice_line_draft_guard()
returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_status text;
begin
 select status into v_status from public.subscription_invoices
 where id=new.invoice_id and provider_account_id=new.provider_account_id;
 if not found or v_status<>'draft' then raise exception 'subscription_invoice_lines_require_draft_invoice'; end if;
 return new;
end;
$$;
create trigger subscription_invoice_line_draft_guard_trg
before insert on public.subscription_invoice_lines
for each row execute function public.subscription_invoice_line_draft_guard();