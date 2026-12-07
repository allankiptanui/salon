-- Allocate the appointment discount exactly across split service attributions.
begin;
create or replace function public.accrue_staff_commission_on_completion()
returns trigger language plpgsql security definer set search_path=public
as $alloc$
declare
  r public.staff_commission_rules%rowtype;
  v_gross integer;
  v_discount integer;
  v_basis integer;
  v_amount integer;
  v_attribution record;
  v_has_attributions boolean;
begin
  if new.status<>'completed' or old.status='completed' then return new; end if;

  select exists(select 1 from public.appointment_service_attributions x where x.appointment_id=new.id)
    into v_has_attributions;
  if v_has_attributions then
    if (select coalesce(sum(x.gross_amount),0) from public.appointment_service_attributions x where x.appointment_id=new.id) <> coalesce(new.gross_price,new.price) then
      raise exception 'commission_attribution_total_mismatch';
    end if;
    for v_attribution in
      select x.*,
        case when coalesce(new.gross_price,0)>0
          then floor(new.discount_amount::numeric*x.gross_amount/new.gross_price)::integer else 0 end as base_discount,
        row_number() over(order by
          case when coalesce(new.gross_price,0)>0
            then (new.discount_amount::numeric*x.gross_amount/new.gross_price
              - floor(new.discount_amount::numeric*x.gross_amount/new.gross_price))
            else 0 end desc,
          x.gross_amount desc,x.id) as remainder_rank,
        sum(case when coalesce(new.gross_price,0)>0
          then floor(new.discount_amount::numeric*x.gross_amount/new.gross_price)::integer else 0 end) over() as base_total
      from public.appointment_service_attributions x where x.appointment_id=new.id
    loop
      v_gross:=v_attribution.gross_amount;
      v_discount:=v_attribution.base_discount
        + case when v_attribution.remainder_rank<=new.discount_amount-v_attribution.base_total then 1 else 0 end;
      v_discount:=least(v_discount,v_gross);
      v_basis:=v_gross-v_discount;
      select * into r from public.staff_commission_rules
      where salon_id=new.salon_id and active
        and (branch_id is null or branch_id=new.branch_id)
        and (service_id is null or service_id=v_attribution.service_id)
        and effective_from<=current_date and (effective_to is null or effective_to>=current_date)
      order by
        case when branch_id is not null and service_id is not null then 4
             when service_id is not null then 3
             when branch_id is not null then 2 else 1 end desc,
        effective_from desc,created_at desc limit 1;
      if found then
        v_amount:=case when r.calculation='fixed' then least(v_basis,round(r.rate)::integer) else round(v_basis*r.rate/100)::integer end;
        insert into public.staff_commission_ledger(
          salon_id,branch_id,staff_id,appointment_id,rule_id,basis_amount,commission_amount,currency,status,
          service_id,attribution_id,gross_basis_amount,discount_amount,rule_snapshot
        ) values(new.salon_id,new.branch_id,v_attribution.staff_id,new.id,r.id,v_basis,greatest(v_amount,0),r.currency,'accrued',
          v_attribution.service_id,v_attribution.id,v_gross,v_discount,
          jsonb_build_object('label',r.label,'calculation',r.calculation,'rate',r.rate,
            'effective_from',r.effective_from,'effective_to',r.effective_to,'branch_id',r.branch_id,'service_id',r.service_id))
        on conflict do nothing;
      end if;
    end loop;
  else
    v_gross:=coalesce(new.gross_price,new.price);
    v_discount:=coalesce(new.discount_amount,0);
    v_basis:=greatest(0,new.price);
    select * into r from public.staff_commission_rules
    where salon_id=new.salon_id and active
      and (branch_id is null or branch_id=new.branch_id)
      and (service_id is null or service_id=new.service_id)
      and effective_from<=current_date and (effective_to is null or effective_to>=current_date)
    order by
      case when branch_id is not null and service_id is not null then 4
           when service_id is not null then 3
           when branch_id is not null then 2 else 1 end desc,
      effective_from desc,created_at desc limit 1;
    if found and new.staff_id is not null then
      v_amount:=case when r.calculation='fixed' then least(v_basis,round(r.rate)::integer) else round(v_basis*r.rate/100)::integer end;
      insert into public.staff_commission_ledger(
        salon_id,branch_id,staff_id,appointment_id,rule_id,basis_amount,commission_amount,currency,status,
        service_id,gross_basis_amount,discount_amount,rule_snapshot
      ) values(new.salon_id,new.branch_id,new.staff_id,new.id,r.id,v_basis,greatest(v_amount,0),r.currency,'accrued',
        new.service_id,v_gross,v_discount,
        jsonb_build_object('label',r.label,'calculation',r.calculation,'rate',r.rate,
          'effective_from',r.effective_from,'effective_to',r.effective_to,'branch_id',r.branch_id,'service_id',r.service_id))
      on conflict do nothing;
    end if;
  end if;
  return new;
end $alloc$;
commit;
