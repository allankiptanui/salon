-- Rollback-only acceptance checks for verified independent marketplace reviews.
begin;

do $$
begin
  begin
    perform * from public.get_my_independent_review_eligibility();
    raise exception 'expected authentication_required';
  exception when sqlstate '28000' then
    null;
  end;

  begin
    perform * from public.get_independent_review_moderation_queue(10);
    raise exception 'expected platform_admin_required';
  exception when insufficient_privilege then
    null;
  end;
end $$;

do $$
declare v_row record;
begin
  select * into v_row
  from public.get_independent_professional_reputation('00000000-0000-0000-0000-000000000000'::uuid);
  if v_row.review_count <> 0 or v_row.reviews <> '[]'::jsonb then
    raise exception 'unexpected_public_reputation_for_unknown_profile';
  end if;
end $$;

do $$
begin
  if has_table_privilege('anon','public.independent_appointment_reviews','select')
     or has_table_privilege('authenticated','public.independent_appointment_reviews','select')
     or has_table_privilege('anon','public.independent_appointment_review_events','select')
     or has_table_privilege('authenticated','public.independent_appointment_review_events','select') then
    raise exception 'review_tables_must_not_be_directly_readable';
  end if;
  if has_function_privilege('anon','public.submit_independent_appointment_review(uuid,smallint,text)','execute') then
    raise exception 'anonymous_review_submission_must_be_denied';
  end if;
end $$;

rollback;
