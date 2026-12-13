-- 0048: reward catalogue and atomic points redemption.
begin;
create table if not exists public.salon_reward_catalog (
 id uuid primary key default gen_random_uuid(),
 salon_id uuid not null references public.salons(id),
 branch_id uuid references public.salon_branches(id),
 title text not null,
 description text not null,
 points_cost integer not null check(points_cost>0),
 stock_limit integer check(stock_limit is null or stock_limit>=0),
 redeemed_count integer not null default 0 check(redeemed_count>=0),
 active boolean not null default true,
 created_by uuid not null references public.profiles(id),
 created_at timestamptz not null default now()
);
create table if not exists public.customer_reward_redemptions (
 id uuid primary key default gen_random_uuid(),
 salon_id uuid not null references public.salons(id),
 customer_id uuid not null references public.profiles(id),
 reward_id uuid not null references public.salon_reward_catalog(id),
 branch_id uuid references public.salon_branches(id),
 points_debited integer not null check(points_debited>0),
 status text not null default 'requested' check(status in ('requested','approved','redeemed','rejected','cancelled')),
 redemption_code text not null,
 approved_by uuid references public.profiles(id),
 redeemed_by uuid references public.profiles(id),
 redeemed_at timestamptz,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(salon_id,redemption_code)
);
create index if not exists customer_reward_redemptions_customer_idx on public.customer_reward_redemptions(salon_id,customer_id,created_at desc);
create index if not exists customer_reward_redemptions_branch_idx on public.customer_reward_redemptions(salon_id,branch_id,status,created_at desc);
alter table public.salon_reward_catalog enable row level security;
alter table public.customer_reward_redemptions enable row level security;
revoke all on public.salon_reward_catalog,public.customer_reward_redemptions from anon,authenticated;

create or replace function public.redeem_customer_reward_for_salon(p_customer uuid,p_salon uuid,p_reward uuid)
returns uuid language plpgsql security definer set search_path=public as $$
declare r public.salon_reward_catalog%rowtype;v_balance integer;v_id uuid;v_code text;
begin
 if not exists(select 1 from public.salon_customers where salon_id=p_salon and customer_id=p_customer and active) then raise exception 'forbidden';end if;
 select * into r from public.salon_reward_catalog where id=p_reward and salon_id=p_salon and active for update;
 if not found then raise exception 'reward_unavailable';end if;
 if r.stock_limit is not null and r.redeemed_count>=r.stock_limit then raise exception 'reward_out_of_stock';end if;
 select points_balance into v_balance from public.customer_loyalty_accounts where salon_id=p_salon and customer_id=p_customer for update;
 if coalesce(v_balance,0)<r.points_cost then raise exception 'insufficient_points';end if;
 v_code:='RW-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,10));
 insert into public.customer_reward_redemptions(salon_id,customer_id,reward_id,branch_id,points_debited,redemption_code)
 values(p_salon,p_customer,p_reward,r.branch_id,r.points_cost,v_code) returning id into v_id;
 update public.customer_loyalty_accounts set points_balance=points_balance-r.points_cost,updated_at=now()
 where salon_id=p_salon and customer_id=p_customer;
 insert into public.customer_loyalty_transactions(salon_id,customer_id,points,source,reference_id,description)
 values(p_salon,p_customer,-r.points_cost,'redemption',v_id,'Redeemed: '||r.title);
 update public.salon_reward_catalog set redeemed_count=redeemed_count+1 where id=r.id;
 insert into public.notifications(user_id,salon_id,title,body)
 values(p_customer,p_salon,'Reward requested','Your reward redemption request has been recorded. Show code '||v_code||' when the salon confirms it.');
 return v_id;
end $$;
revoke all on function public.redeem_customer_reward_for_salon(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.redeem_customer_reward_for_salon(uuid,uuid,uuid) to service_role;
commit;