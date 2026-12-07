-- Make commission discount allocations reconcile exactly across split services.
-- Also cap a fixed-KES commission at its net service basis.
create or replace function public.accrue_staff_commission_on_completion()
returns trigger language plpgsql security definer set search_path=public
as $$
declare
  r public.staff_commission_rules%rowtype;
  v_gross integer;
  v_discount integer;
  v_basis integer;
  v_amount integer;
  v_attribution record;
  v_has_attributions boolean;
  v_allocated_discount integer;
begin
  if new.status<>'completed' or old.status='completed' then return new; end if;

  select exists(select 1 from public.appointment_service_attributions x where x.appointment_id=new.id)
    into v_has_attributions;

  if v_has_attributions then
    if (select coalesce(sum(x.gross_amount),0) from public.appointment_service_attributions x where x.appointment_id=new.id)
       <> coalesce(new.gross_price,new.price) then
      raise exception 'commission_attribution_total_mismatch';
    end if;

    for v_attribution in
      with shares as (
        select x.*,
          floor(coalesce(new.discount_amount,0)::numeric*x.gross_amount/
            nullif(coalesce(new.gross_price,new.price),0))::integer as base_discount,
          (coalesce(new.discount_amount,0)::numeric*x.gross_amount/
            nullif(coalesce(new.gross_price,new.price),0))
          - floor(coalesce(new.discount_amount,0)::numeric*x.gross_amount/
            nullif(coalesce(new.gross_price,new.price),0)) as fractional_remainder
        from public.appointment_service_attributions x
        where x.appointment_id=new.id
      ), ranked as (
        select shares.*,
          row_number() over(order by fractional_remainder desc,gross_amount desc,id) as allocation_rank,
          sum(base_discount) over() as allocated_base
        from shares
      )
      select ranked.*,
        (base_discount + case
          when allocation_rank <= greatest(0,coalesce(new.discount_amount,0)-allocated_base)
          then 1 else 0 end)::integer as allocated_discount
      from ranked
      order by id
    loop
      v_gross:=v_attribution.gross_amount;
      v_discount:=v_attribution.allocated_discount;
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
        v_amount:=greatest(0,least(v_basis,
          case when r.calculation='fixed' then round(r.rate)::integer
               else round(v_basis*r.rate/100)::integer end));
        insert into public.staff_commission_ledger(
          salon_id,branch_id,staff_id,appointment_id,rule_id,basis_amount,commission_amount,currency,status,
          service_id,attribution_id,gross_basis_amount,discount_amount,rule_snapshot
        ) values(new.salon_id,new.branch_id,v_attribution.staff_id,new.id,r.id,v_basis,v_amount,r.currency,'accrued',
          v_attribution.service_id,v_attribution.id,v_gross,v_discount,
          jsonb_build_object('label',r.label,'calculation',r.calculation,'rate',r.rate,
            'effective_from',r.effective_from,'effective_to',r.effective_to,'branch_id',r.branch_id,'service_id',r.service_id))
        on conflict do nothing;
      end if;
    end loop;

    select coalesce(sum(x.discount_amount),0) into v_allocated_discount
    from public.staff_commission_ledger x
    where x.appointment_id=new.id and x.attribution_id in (
      select a.id from public.appointment_service_attributions a where a.appointment_id=new.id
    );
    if coalesce(new.discount_amount,0)>0 then
      if (select coalesce(sum(v.allocated_discount),0)
          from (
            select floor(new.discount_amount::numeric*x.gross_amount/
              nullif(coalesce(new.gross_price,new.price),0))::integer as base_discount
            from public.appointment_service_attributions x where x.appointment_id=new.id
          ) v) > new.discount_amount then
        raise exception 'commission_discount_allocation_invalid';
      end if;
    end if;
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
      v_amount:=greatest(0,least(v_basis,
        case when r.calculation='fixed' then round(r.rate)::integer
             else round(v_basis*r.rate/100)::integer end));
      insert into public.staff_commission_ledger(
        salon_id,branch_id,staff_id,appointment_id,rule_id,basis_amount,commission_amount,currency,status,
        service_id,gross_basis_amount,discount_amount,rule_snapshot
      ) values(new.salon_id,new.branch_id,new.staff_id,new.id,r.id,v_basis,v_amount,r.currency,'accrued',
        new.service_id,v_gross,v_discount,
        jsonb_build_object('label',r.label,'calculation',r.calculation,'rate',r.rate,
          'effective_from',r.effective_from,'effective_to',r.effective_to,'branch_id',r.branch_id,'service_id',r.service_id))
      on conflict do nothing;
    end if;
  end if;
  return new;
end $$;
