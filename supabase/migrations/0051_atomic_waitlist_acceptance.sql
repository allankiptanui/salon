-- 0051: make waitlist offer acceptance single-use and atomic.
begin;
create or replace function public.accept_waitlist_offer_for_salon(p_customer uuid,p_salon uuid,p_waitlist uuid)
returns uuid language plpgsql security definer set search_path=public as $$
declare w public.customer_waitlist%rowtype;v_appointment uuid;
begin
 if not exists(select 1 from public.salon_customers where salon_id=p_salon and customer_id=p_customer and active) then raise exception 'forbidden';end if;
 select * into w from public.customer_waitlist where id=p_waitlist and salon_id=p_salon and customer_id=p_customer for update;
 if not found then raise exception 'not_found';end if;
 if w.status='booked' and w.appointment_id is not null then return w.appointment_id;end if;
 if w.status<>'offered' or w.offered_start is null or w.offered_staff_id is null then raise exception 'invalid_offer';end if;
 if w.offer_expires_at is null or w.offer_expires_at<=now() then
  update public.customer_waitlist set status='expired',updated_at=now() where id=w.id;
  raise exception 'offer_expired';
 end if;
 v_appointment:=public.book_appointment_for_salon(p_salon,w.branch_id,p_customer,w.service_id,w.offered_staff_id,w.offered_start,
   'Accepted from salon waitlist offer','waitlist-'||w.id::text);
 update public.customer_waitlist set status='booked',appointment_id=v_appointment,updated_at=now() where id=w.id;
 return v_appointment;
end $$;
revoke all on function public.accept_waitlist_offer_for_salon(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.accept_waitlist_offer_for_salon(uuid,uuid,uuid) to service_role;
commit;