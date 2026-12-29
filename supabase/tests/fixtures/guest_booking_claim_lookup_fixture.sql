-- Disposable PostgreSQL fixture for guest claim lookup acceptance.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin;

create table public.guest_booking_claims (
  id uuid primary key,
  salon_id uuid not null,
  appointment_id uuid not null,
  token_hash bytea not null,
  expires_at timestamptz not null,
  claimed_at timestamptz,
  claimed_by uuid
);

create table public.appointments (
  id uuid primary key,
  salon_id uuid not null,
  customer_id uuid,
  guest_email text,
  status text not null,
  payment_hold_expires_at timestamptz
);

insert into public.appointments(id,salon_id,customer_id,guest_email,status,payment_hold_expires_at) values
 ('11111111-1111-4111-8111-111111111111','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',null,'guest@example.test','pending',now()+interval '1 hour'),
 ('22222222-2222-4222-8222-222222222222','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',null,'claimed@example.test','pending',now()+interval '1 hour'),
 ('33333333-3333-4333-8333-333333333333','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',null,'expired@example.test','pending',now()-interval '1 minute');

insert into public.guest_booking_claims(id,salon_id,appointment_id,token_hash,expires_at,claimed_at) values
 ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','11111111-1111-4111-8111-111111111111',decode(repeat('a',64),'hex'),now()+interval '1 hour',null),
 ('cccccccc-cccc-4ccc-8ccc-cccccccccccc','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','22222222-2222-4222-8222-222222222222',decode(repeat('b',64),'hex'),now()+interval '1 hour',now()),
 ('dddddddd-dddd-4ddd-8ddd-dddddddddddd','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','33333333-3333-4333-8333-333333333333',decode(repeat('c',64),'hex'),now()+interval '1 hour',null);
