begin;

create table if not exists public.cash_expense_limits (
 id uuid primary key default gen_random_uuid(),
 salon_id uuid not null references public.salons(id) on delete cascade,
 branch_id uuid not null,
 category text not null check (length(trim(category)) between 2 and 80),
 limit_amount integer not null check (limit_amount>=0 and limit_amount<=10000000),
 active boolean not null default true,
 updated_by uuid not null references public.profiles(id),
 updated_at timestamptz not null default now(),
 constraint cash_expense_limit_branch_fk foreign key (salon_id,branch_id)
  references public.salon_branches(salon_id,id),
 unique(salon_id,branch_id,category)
);
create table if not exists public.cash_expense_approval_requests (
 id uuid primary key default gen_random_uuid(),
 salon_id uuid not null references public.salons(id) on delete cascade,
 branch_id uuid not null,
 session_id uuid not null references public.cash_drawer_sessions(id) on delete restrict,
 requested_by uuid not null references public.profiles(id),
 amount integer not null check (amount>0),
 category text not null,
 note text not null,
 idempotency_key text not null,
 status text not null default 'pending' check (status in ('pending','approved','rejected')),
 decided_by uuid references public.profiles(id),
 decided_at timestamptz,
 decision_note text,
 cash_entry_id uuid references public.cash_drawer_entries(id),
 created_at timestamptz not null default now(),
 constraint cash_expense_request_branch_fk foreign key (salon_id,branch_id)
  references public.salon_branches(salon_id,id),
 constraint cash_expense_request_no_self_approval check (decided_by is null or decided_by<>requested_by),
 unique(salon_id,session_id,idempotency_key)
);
create index if not exists cash_expense_approval_inbox_idx
 on public.cash_expense_approval_requests(salon_id,branch_id,status,created_at desc);
alter table public.cash_expense_limits enable row level security;
alter table public.cash_expense_approval_requests enable row level security;
revoke all on public.cash_expense_limits,public.cash_expense_approval_requests from public,anon,authenticated;
grant all on public.cash_expense_limits,public.cash_expense_approval_requests to service_role;

create or replace function public.decide_cash_expense_request_for_salon(
 p_actor uuid,p_salon uuid,p_request uuid,p_approve boolean,p_note text default null
) returns uuid language plpgsql security definer set search_path=public as $$
declare r public.cash_expense_approval_requests%rowtype; d public.cash_drawer_sessions%rowtype;
 v_role text; v_balance integer; v_entry uuid;
begin
 select role into v_role from public.salon_memberships where salon_id=p_salon and user_id=p_actor and active;
 if coalesce(v_role,'') not in ('manager','admin') then raise exception 'forbidden'; end if;
 select * into r from public.cash_expense_approval_requests where id=p_request and salon_id=p_salon for update;
 if not found or r.status<>'pending' then raise exception 'request_not_pending'; end if;
 if r.requested_by=p_actor then raise exception 'cannot_self_approve'; end if;
 if v_role='manager' and not public.cash_actor_can_access_branch(p_actor,p_salon,r.branch_id,array['manager']) then raise exception 'branch_forbidden'; end if;
 if p_approve then
  select * into d from public.cash_drawer_sessions where id=r.session_id and salon_id=p_salon and branch_id=r.branch_id and closed_at is null for update;
  if not found then raise exception 'drawer_required'; end if;
  select d.opening_float+coalesce(sum(amount) filter(where direction='in'),0)-coalesce(sum(amount) filter(where direction='out'),0)
   into v_balance from public.cash_drawer_entries where session_id=d.id;
  if r.amount>v_balance then raise exception 'insufficient_drawer_cash'; end if;
  insert into public.cash_drawer_entries(salon_id,branch_id,session_id,entry_type,direction,amount,category,note,created_by,idempotency_key)
   values(p_salon,r.branch_id,r.session_id,'expense','out',r.amount,r.category,r.note,p_actor,'approved:'||r.id::text)
   returning id into v_entry;
  update public.cash_expense_approval_requests set status='approved',decided_by=p_actor,decided_at=now(),
   decision_note=nullif(trim(coalesce(p_note,'')),''),cash_entry_id=v_entry where id=r.id;
 else
  update public.cash_expense_approval_requests set status='rejected',decided_by=p_actor,decided_at=now(),
   decision_note=nullif(trim(coalesce(p_note,'')),'') where id=r.id;
 end if;
 insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
 values(p_actor,p_salon,case when p_approve then 'cash.expense.approved' else 'cash.expense.rejected' end,
  'cash_expense_approval_request',r.id::text,jsonb_build_object('branch_id',r.branch_id,'amount',r.amount,'category',r.category,'requester',r.requested_by));
 return v_entry;
end;
$$;
revoke all on function public.decide_cash_expense_request_for_salon(uuid,uuid,uuid,boolean,text) from public,anon,authenticated;
grant execute on function public.decide_cash_expense_request_for_salon(uuid,uuid,uuid,boolean,text) to service_role;


create table if not exists public.cash_drawer_open_requests (
 id uuid primary key default gen_random_uuid(),
 salon_id uuid not null references public.salons(id) on delete cascade,
 branch_id uuid not null,
 requested_by uuid not null references public.profiles(id),
 opening_float integer not null check (opening_float>=0),
 status text not null default 'pending' check (status in ('pending','approved','rejected')),
 decided_by uuid references public.profiles(id),
 decided_at timestamptz,
 decision_note text,
 drawer_session_id uuid references public.cash_drawer_sessions(id),
 created_at timestamptz not null default now(),
 constraint cash_drawer_open_request_branch_fk foreign key (salon_id,branch_id)
  references public.salon_branches(salon_id,id),
 constraint cash_drawer_open_request_no_self_approval check (decided_by is null or decided_by<>requested_by)
);
create unique index if not exists cash_drawer_one_pending_open_request
 on public.cash_drawer_open_requests(salon_id,branch_id) where status='pending';
alter table public.cash_drawer_open_requests enable row level security;
revoke all on public.cash_drawer_open_requests from public,anon,authenticated;
grant all on public.cash_drawer_open_requests to service_role;

create or replace function public.decide_cash_drawer_open_request_for_salon(
 p_actor uuid,p_salon uuid,p_request uuid,p_approve boolean,p_note text default null
) returns uuid language plpgsql security definer set search_path=public as $$
declare r public.cash_drawer_open_requests%rowtype; v_role text; v_session uuid;
begin
 select role into v_role from public.salon_memberships where salon_id=p_salon and user_id=p_actor and active;
 if coalesce(v_role,'') not in ('manager','admin') then raise exception 'forbidden'; end if;
 select * into r from public.cash_drawer_open_requests where id=p_request and salon_id=p_salon for update;
 if not found or r.status<>'pending' then raise exception 'request_not_pending'; end if;
 if r.requested_by=p_actor then raise exception 'cannot_self_approve'; end if;
 if v_role='manager' and not public.cash_actor_can_access_branch(p_actor,p_salon,r.branch_id,array['manager']) then raise exception 'branch_forbidden'; end if;
 if p_approve then
  v_session:=public.open_cash_drawer_for_salon(r.requested_by,p_salon,r.branch_id,r.opening_float);
  update public.cash_drawer_open_requests set status='approved',decided_by=p_actor,decided_at=now(),
   decision_note=nullif(trim(coalesce(p_note,'')),''),drawer_session_id=v_session where id=r.id;
  insert into public.notifications(user_id,salon_id,title,body)
   values(r.requested_by,p_salon,'Cash drawer opening approved','Your branch cash drawer is open. Record all cash transactions against the authorised shift.');
 else
  update public.cash_drawer_open_requests set status='rejected',decided_by=p_actor,decided_at=now(),
   decision_note=nullif(trim(coalesce(p_note,'')),'') where id=r.id;
  insert into public.notifications(user_id,salon_id,title,body)
   values(r.requested_by,p_salon,'Cash drawer opening declined','Your request to open the branch cash drawer was declined. Contact the branch manager.');
 end if;
 insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
 values(p_actor,p_salon,case when p_approve then 'cash.drawer_open.approved' else 'cash.drawer_open.rejected' end,
  'cash_drawer_open_request',r.id::text,jsonb_build_object('branch_id',r.branch_id,'requested_by',r.requested_by,'opening_float',r.opening_float));
 return v_session;
end;
$$;
revoke all on function public.decide_cash_drawer_open_request_for_salon(uuid,uuid,uuid,boolean,text) from public,anon,authenticated;
grant execute on function public.decide_cash_drawer_open_request_for_salon(uuid,uuid,uuid,boolean,text) to service_role;


commit;
