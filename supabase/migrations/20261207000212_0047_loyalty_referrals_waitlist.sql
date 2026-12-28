-- 0047: loyalty, referral rewards and customer waitlist foundation.
begin;
create table if not exists public.customer_loyalty_accounts (
 salon_id uuid not null references public.salons(id),
 customer_id uuid not null references public.profiles(id),
 points_balance integer not null default 0 check(points_balance>=0),
 lifetime_points integer not null default 0 check(lifetime_points>=0),
 tier text not null default 'member',
 updated_at timestamptz not null default now(),
 primary key(salon_id,customer_id)
);
create table if not exists public.customer_loyalty_transactions (
 id uuid primary key default gen_random_uuid(),
 salon_id uuid not null references public.salons(id),
 customer_id uuid not null references public.profiles(id),
 points integer not null check(points<>0),
 source text not null check(source in ('completed_appointment','referral_reward','redemption','admin_adjustment')),
 reference_id uuid,
 description text not null,
 created_by uuid references public.profiles(id),
 created_at timestamptz not null default now(),
 unique(salon_id,customer_id,source,reference_id)
);
create table if not exists public.customer_referral_codes (
 salon_id uuid not null references public.salons(id),
 customer_id uuid not null references public.profiles(id),
 code text not null,
 active boolean not null default true,
 created_at timestamptz not null default now(),
 primary key(salon_id,customer_id),
 unique(salon_id,code)
);
create table if not exists public.customer_referrals (
 id uuid primary key default gen_random_uuid(),
 salon_id uuid not null references public.salons(id),
 referrer_id uuid not null references public.profiles(id),
 referred_customer_id uuid not null references public.profiles(id),
 referral_code text not null,
 status text not null default 'pending' check(status in ('pending','qualified','rewarded','rejected')),
 qualifying_appointment_id uuid references public.appointments(id),
 reward_points integer not null default 100,
 created_at timestamptz not null default now(),
 rewarded_at timestamptz,
 check(referrer_id<>referred_customer_id),
 unique(salon_id,referred_customer_id)
);
create table if not exists public.customer_waitlist (
 id uuid primary key default gen_random_uuid(),
 salon_id uuid not null references public.salons(id),
 branch_id uuid not null references public.salon_branches(id),
 customer_id uuid not null references public.profiles(id),
 service_id uuid not null references public.salon_services(id),
 preferred_staff_id uuid references public.staff_profiles(user_id),
 desired_date date,
 time_preference text not null default 'any' check(time_preference in ('morning','afternoon','evening','any')),
 status text not null default 'waiting' check(status in ('waiting','offered','booked','expired','cancelled')),
 offered_start timestamptz,
 offered_end timestamptz,
 offered_staff_id uuid references public.staff_profiles(user_id),
 offer_expires_at timestamptz,
 appointment_id uuid references public.appointments(id),
 customer_note text,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create unique index if not exists customer_waitlist_one_active_request
 on public.customer_waitlist(salon_id,branch_id,customer_id,service_id)
 where status in ('waiting','offered');
create index if not exists customer_waitlist_branch_queue_idx
 on public.customer_waitlist(salon_id,branch_id,status,created_at);

insert into public.salon_settings(salon_id,key,value)
select id,'loyalty_points_per_100_kes','1' from public.salons on conflict(salon_id,key) do nothing;
insert into public.salon_settings(salon_id,key,value)
select id,'referral_reward_points','100' from public.salons on conflict(salon_id,key) do nothing;

alter table public.customer_loyalty_accounts enable row level security;
alter table public.customer_loyalty_transactions enable row level security;
alter table public.customer_referral_codes enable row level security;
alter table public.customer_referrals enable row level security;
alter table public.customer_waitlist enable row level security;
revoke all on public.customer_loyalty_accounts,public.customer_loyalty_transactions,public.customer_referral_codes,public.customer_referrals,public.customer_waitlist from anon,authenticated;

create or replace function public.award_customer_loyalty_and_referral()
returns trigger language plpgsql security definer set search_path=public
as $$
declare v_points integer;v_tx uuid;v_ref public.customer_referrals%rowtype;v_reward integer;
begin
 if new.status<>'completed' or old.status='completed' or new.payment_status<>'paid' then return new;end if;
 v_points:=greatest(0,(new.price/100)*public.setting_int_for_salon(new.salon_id,'loyalty_points_per_100_kes',1));
 if v_points>0 then
  insert into public.customer_loyalty_transactions(salon_id,customer_id,points,source,reference_id,description)
  values(new.salon_id,new.customer_id,v_points,'completed_appointment',new.id,'Points earned for completed paid appointment')
  on conflict(salon_id,customer_id,source,reference_id) do nothing returning id into v_tx;
  if v_tx is not null then
   insert into public.customer_loyalty_accounts(salon_id,customer_id,points_balance,lifetime_points,updated_at)
   values(new.salon_id,new.customer_id,v_points,v_points,now())
   on conflict(salon_id,customer_id) do update set points_balance=customer_loyalty_accounts.points_balance+excluded.points_balance,
     lifetime_points=customer_loyalty_accounts.lifetime_points+excluded.lifetime_points,updated_at=now();
   insert into public.notifications(user_id,salon_id,title,body)
   values(new.customer_id,new.salon_id,'Loyalty points earned',v_points||' points have been added to your salon rewards balance.');
  end if;
 end if;
 select * into v_ref from public.customer_referrals
  where salon_id=new.salon_id and referred_customer_id=new.customer_id and status='pending' for update;
 if found then
  v_reward:=coalesce(v_ref.reward_points,public.setting_int_for_salon(new.salon_id,'referral_reward_points',100));
  insert into public.customer_loyalty_transactions(salon_id,customer_id,points,source,reference_id,description)
  values(new.salon_id,v_ref.referrer_id,v_reward,'referral_reward',v_ref.id,'Referral reward for a qualifying completed booking')
  on conflict(salon_id,customer_id,source,reference_id) do nothing returning id into v_tx;
  if v_tx is not null then
   insert into public.customer_loyalty_accounts(salon_id,customer_id,points_balance,lifetime_points,updated_at)
   values(new.salon_id,v_ref.referrer_id,v_reward,v_reward,now())
   on conflict(salon_id,customer_id) do update set points_balance=customer_loyalty_accounts.points_balance+excluded.points_balance,
    lifetime_points=customer_loyalty_accounts.lifetime_points+excluded.lifetime_points,updated_at=now();
  end if;
  insert into public.customer_loyalty_transactions(salon_id,customer_id,points,source,reference_id,description)
  values(new.salon_id,new.customer_id,v_reward,'referral_reward',v_ref.id,'Welcome referral reward for first qualifying completed booking')
  on conflict(salon_id,customer_id,source,reference_id) do nothing returning id into v_tx;
  if v_tx is not null then
   insert into public.customer_loyalty_accounts(salon_id,customer_id,points_balance,lifetime_points,updated_at)
   values(new.salon_id,new.customer_id,v_reward,v_reward,now())
   on conflict(salon_id,customer_id) do update set points_balance=customer_loyalty_accounts.points_balance+excluded.points_balance,
    lifetime_points=customer_loyalty_accounts.lifetime_points+excluded.lifetime_points,updated_at=now();
  end if;
  update public.customer_referrals set status='rewarded',qualifying_appointment_id=new.id,rewarded_at=now() where id=v_ref.id;
  insert into public.notifications(user_id,salon_id,title,body)
  values(v_ref.referrer_id,new.salon_id,'Referral reward earned','Your referral completed a qualifying appointment. Rewards have been added to your balance.'),
        (new.customer_id,new.salon_id,'Referral welcome reward','Your qualifying first booking earned referral points.');
 end if;
 return new;
end $$;
drop trigger if exists appointments_loyalty_rewards on public.appointments;
create trigger appointments_loyalty_rewards after update of status on public.appointments
for each row execute function public.award_customer_loyalty_and_referral();
revoke all on function public.award_customer_loyalty_and_referral() from public,anon,authenticated;
commit;