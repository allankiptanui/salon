-- Disposable multi-session concurrency stress fixture; CI only.
insert into auth.users(id) values
 ('60000000-0000-4000-8000-000000000001');
insert into public.profiles(id,email,full_name,role) values
 ('60000000-0000-4000-8000-000000000001','inventory-concurrency@ci.invalid',
  'Inventory Concurrency Probe','admin');
create table public.inventory_ci_concurrency_probe (
  id integer primary key check(id=1),
  updates bigint not null default 0
);
insert into public.inventory_ci_concurrency_probe(id,updates) values(1,0);
