-- Verified independent marketplace reviews and reputation.
-- Applied to live Supabase as migration 20261218180420.
create table public.independent_appointment_reviews (
 id uuid primary key default gen_random_uuid(),
 appointment_id uuid not null unique references public.independent_appointments(id) on delete restrict,
 customer_id uuid not null references public.profiles(id) on delete restrict,
 provider_account_id uuid not null references public.provider_accounts(id) on delete restrict,
 professional_profile_id uuid not null references public.professional_profiles(id) on delete restrict,
 rating smallint not null check (rating between 1 and 5),
 comment text check (comment is null or length(comment)<=1200),
 status text not null default 'pending_review' check(status in ('pending_review','published','hidden','rejected')),
 moderation_reason text check(moderation_reason is null or length(moderation_reason)<=500),
 moderated_by uuid references public.profiles(id) on delete restrict,
 moderated_at timestamptz,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index independent_appointment_reviews_profile_status_created_idx on public.independent_appointment_reviews(professional_profile_id,status,created_at desc);
create index independent_appointment_reviews_customer_created_idx on public.independent_appointment_reviews(customer_id,created_at desc);
create table public.independent_appointment_review_events (
 id bigint generated always as identity primary key,
 review_id uuid not null references public.independent_appointment_reviews(id) on delete restrict,
 appointment_id uuid not null references public.independent_appointments(id) on delete restrict,
 professional_profile_id uuid not null references public.professional_profiles(id) on delete restrict,
 actor_id uuid references public.profiles(id) on delete restrict,
 event_type text not null check(event_type in ('review.submitted','review.published','review.hidden','review.rejected')),
 from_status text,to_status text not null,
 reason text check(reason is null or length(reason)<=500),
 metadata jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now()
);
create index independent_appointment_review_events_review_idx on public.independent_appointment_review_events(review_id,created_at);
alter table public.independent_appointment_reviews enable row level security;
alter table public.independent_appointment_review_events enable row level security;
revoke all on public.independent_appointment_reviews from anon,authenticated;
revoke all on public.independent_appointment_review_events from anon,authenticated;
revoke all on sequence public.independent_appointment_review_events_id_seq from anon,authenticated;

create function private.get_my_independent_review_eligibility()
returns table(appointment_id uuid,professional_profile_id uuid,professional_name text,service_name text,completed_at timestamptz,can_review boolean)
language plpgsql stable security definer set search_path=pg_catalog,public,auth,private as $$
declare v_uid uuid:=auth.uid();
begin
 if v_uid is null then raise exception 'authentication_required' using errcode='28000'; end if;
 if not exists(select 1 from public.profiles p where p.id=v_uid and p.role='customer' and p.suspended_at is null and p.deleted_at is null)
 then raise exception 'active_customer_account_required' using errcode='42501'; end if;
 return query
 select a.id,a.professional_profile_id,pp.display_name,a.service_name_snapshot,a.service_ended_at,(r.id is null)
 from public.independent_appointments a
 join public.professional_profiles pp on pp.id=a.professional_profile_id
 left join public.independent_appointment_reviews r on r.appointment_id=a.id
 where a.customer_id=v_uid and a.status='completed' and a.service_ended_at is not null
 order by a.service_ended_at desc;
end $$;
create function public.get_my_independent_review_eligibility()
returns table(appointment_id uuid,professional_profile_id uuid,professional_name text,service_name text,completed_at timestamptz,can_review boolean)
language sql stable security invoker set search_path=pg_catalog,public,auth,private
as $$ select * from private.get_my_independent_review_eligibility() $$;

create function private.submit_independent_appointment_review(p_appointment_id uuid,p_rating smallint,p_comment text default null)
returns uuid language plpgsql security definer set search_path=pg_catalog,public,auth,private as $$
declare v_uid uuid:=auth.uid(); v_ap public.independent_appointments%rowtype; v_review_id uuid; v_comment text:=nullif(btrim(p_comment),'');
begin
 if v_uid is null then raise exception 'authentication_required' using errcode='28000'; end if;
 if p_rating is null or p_rating not between 1 and 5 then raise exception 'rating_must_be_between_1_and_5' using errcode='22023'; end if;
 if v_comment is not null and length(v_comment)>1200 then raise exception 'review_comment_too_long' using errcode='22023'; end if;
 if not exists(select 1 from public.profiles p where p.id=v_uid and p.role='customer' and p.suspended_at is null and p.deleted_at is null)
 then raise exception 'active_customer_account_required' using errcode='42501'; end if;
 select * into v_ap from public.independent_appointments a where a.id=p_appointment_id and a.customer_id=v_uid for update;
 if not found then raise exception 'eligible_completed_booking_not_found' using errcode='P0002'; end if;
 if v_ap.status<>'completed' or v_ap.service_ended_at is null then raise exception 'review_requires_completed_booking' using errcode='42501'; end if;
 if exists(select 1 from public.professional_profiles pp where pp.id=v_ap.professional_profile_id and pp.user_id=v_uid)
 or exists(select 1 from public.provider_account_memberships pam where pam.provider_account_id=v_ap.provider_account_id and pam.user_id=v_uid and pam.active)
 then raise exception 'provider_cannot_review_own_booking' using errcode='42501'; end if;
 insert into public.independent_appointment_reviews(appointment_id,customer_id,provider_account_id,professional_profile_id,rating,comment)
 values(v_ap.id,v_uid,v_ap.provider_account_id,v_ap.professional_profile_id,p_rating,v_comment) returning id into v_review_id;
 insert into public.independent_appointment_review_events(review_id,appointment_id,professional_profile_id,actor_id,event_type,to_status)
 values(v_review_id,v_ap.id,v_ap.professional_profile_id,v_uid,'review.submitted','pending_review');
 return v_review_id;
exception when unique_violation then raise exception 'review_already_submitted_for_booking' using errcode='23505';
end $$;
create function public.submit_independent_appointment_review(p_appointment_id uuid,p_rating smallint,p_comment text default null)
returns uuid language sql security invoker set search_path=pg_catalog,public,auth,private
as $$ select private.submit_independent_appointment_review(p_appointment_id,p_rating,p_comment) $$;

create function private.get_independent_professional_reputation(p_professional_profile_id uuid)
returns table(average_rating numeric,review_count bigint,rating_distribution jsonb,reviews jsonb)
language sql stable security definer set search_path=pg_catalog,public,auth,private as $$
 with eligible as (
  select r.*,a.service_name_snapshot,
   row_number() over(partition by r.customer_id,r.professional_profile_id order by r.created_at desc,r.id desc) customer_provider_rank
  from public.independent_appointment_reviews r
  join public.independent_appointments a on a.id=r.appointment_id
  join public.professional_profiles pp on pp.id=r.professional_profile_id
  where r.professional_profile_id=p_professional_profile_id and r.status='published'
   and a.status='completed' and pp.publication_status='published' and pp.discoverable
 ), counted as (select * from eligible where customer_provider_rank=1)
 select round(avg(rating)::numeric,2),count(*)::bigint,
  coalesce((select jsonb_object_agg(stars::text,n) from (select rating stars,count(*)::int n from counted group by rating) d),'{}'::jsonb),
  coalesce((select jsonb_agg(jsonb_build_object('rating',x.rating,'comment',x.comment,'service_name',x.service_name_snapshot,'created_at',x.created_at,'verified',true) order by x.created_at desc)
    from (select * from counted order by created_at desc limit 20) x),'[]'::jsonb)
 from counted
$$;
create function public.get_independent_professional_reputation(p_professional_profile_id uuid)
returns table(average_rating numeric,review_count bigint,rating_distribution jsonb,reviews jsonb)
language sql stable security invoker set search_path=pg_catalog,public,auth,private
as $$ select * from private.get_independent_professional_reputation(p_professional_profile_id) $$;

create function private.get_independent_review_moderation_queue(p_limit integer default 50)
returns table(review_id uuid,appointment_id uuid,professional_profile_id uuid,professional_name text,customer_id uuid,rating smallint,comment text,created_at timestamptz)
language plpgsql stable security definer set search_path=pg_catalog,public,auth,private as $$
begin
 if not private.is_platform_admin() then raise exception 'platform_admin_required' using errcode='42501'; end if;
 return query select r.id,r.appointment_id,r.professional_profile_id,pp.display_name,r.customer_id,r.rating,r.comment,r.created_at
 from public.independent_appointment_reviews r join public.professional_profiles pp on pp.id=r.professional_profile_id
 where r.status='pending_review' order by r.created_at asc limit greatest(1,least(coalesce(p_limit,50),100));
end $$;
create function public.get_independent_review_moderation_queue(p_limit integer default 50)
returns table(review_id uuid,appointment_id uuid,professional_profile_id uuid,professional_name text,customer_id uuid,rating smallint,comment text,created_at timestamptz)
language sql stable security invoker set search_path=pg_catalog,public,auth,private
as $$ select * from private.get_independent_review_moderation_queue(p_limit) $$;

create function private.moderate_independent_appointment_review(p_review_id uuid,p_decision text,p_reason text default null)
returns void language plpgsql security definer set search_path=pg_catalog,public,auth,private as $$
declare v_uid uuid:=auth.uid(); v_old text; v_new text;
begin
 if not private.is_platform_admin() then raise exception 'platform_admin_required' using errcode='42501'; end if;
 if p_decision not in ('publish','hide','reject') then raise exception 'invalid_review_moderation_decision' using errcode='22023'; end if;
 if p_reason is not null and length(p_reason)>500 then raise exception 'moderation_reason_too_long' using errcode='22023'; end if;
 v_new:=case p_decision when 'publish' then 'published' when 'hide' then 'hidden' else 'rejected' end;
 select status into v_old from public.independent_appointment_reviews where id=p_review_id for update;
 if not found then raise exception 'review_not_found' using errcode='P0002'; end if;
 if v_old not in ('pending_review','published','hidden') then raise exception 'review_cannot_be_moderated_from_current_state' using errcode='22023'; end if;
 update public.independent_appointment_reviews set status=v_new,moderation_reason=nullif(btrim(p_reason),''),moderated_by=v_uid,moderated_at=now(),updated_at=now() where id=p_review_id;
 insert into public.independent_appointment_review_events(review_id,appointment_id,professional_profile_id,actor_id,event_type,from_status,to_status,reason)
 select id,appointment_id,professional_profile_id,v_uid,
  case v_new when 'published' then 'review.published' when 'hidden' then 'review.hidden' else 'review.rejected' end,
  v_old,v_new,p_reason
 from public.independent_appointment_reviews where id=p_review_id;
end $$;
create function public.moderate_independent_appointment_review(p_review_id uuid,p_decision text,p_reason text default null)
returns void language sql security invoker set search_path=pg_catalog,public,auth,private
as $$ select private.moderate_independent_appointment_review(p_review_id,p_decision,p_reason) $$;

revoke all on function private.get_my_independent_review_eligibility() from public,anon;
revoke all on function private.submit_independent_appointment_review(uuid,smallint,text) from public,anon;
revoke all on function private.get_independent_professional_reputation(uuid) from public;
revoke all on function private.get_independent_review_moderation_queue(integer) from public,anon;
revoke all on function private.moderate_independent_appointment_review(uuid,text,text) from public,anon;
grant execute on function private.get_my_independent_review_eligibility() to authenticated;
grant execute on function private.submit_independent_appointment_review(uuid,smallint,text) to authenticated;
grant execute on function private.get_independent_professional_reputation(uuid) to anon,authenticated;
grant execute on function private.get_independent_review_moderation_queue(integer) to authenticated;
grant execute on function private.moderate_independent_appointment_review(uuid,text,text) to authenticated;
revoke all on function public.get_my_independent_review_eligibility() from public,anon;
revoke all on function public.submit_independent_appointment_review(uuid,smallint,text) from public,anon;
revoke all on function public.get_independent_professional_reputation(uuid) from public;
revoke all on function public.get_independent_review_moderation_queue(integer) from public,anon;
revoke all on function public.moderate_independent_appointment_review(uuid,text,text) from public,anon;
grant execute on function public.get_my_independent_review_eligibility() to authenticated;
grant execute on function public.submit_independent_appointment_review(uuid,smallint,text) to authenticated;
grant execute on function public.get_independent_professional_reputation(uuid) to anon,authenticated;
grant execute on function public.get_independent_review_moderation_queue(integer) to authenticated;
grant execute on function public.moderate_independent_appointment_review(uuid,text,text) to authenticated;
