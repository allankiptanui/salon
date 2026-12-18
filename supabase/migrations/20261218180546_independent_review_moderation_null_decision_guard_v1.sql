-- Reject NULL moderation decisions explicitly before status transitions.
create or replace function private.moderate_independent_appointment_review(p_review_id uuid,p_decision text,p_reason text default null)
returns void language plpgsql security definer set search_path=pg_catalog,public,auth,private as $$
declare v_uid uuid:=auth.uid(); v_old text; v_new text;
begin
 if not private.is_platform_admin() then raise exception 'platform_admin_required' using errcode='42501'; end if;
 if p_decision is null or p_decision not in ('publish','hide','reject') then raise exception 'invalid_review_moderation_decision' using errcode='22023'; end if;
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
