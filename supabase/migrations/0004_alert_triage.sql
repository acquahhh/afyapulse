-- Slice 4: alert triage.
-- Staff act on all open alerts of one call at a time through triage_call_alerts().
-- Direct UPDATEs on alerts are no longer allowed, so every status change is audited.
--
--   acknowledge : open -> acknowledged      ("I have called / am handling this")
--   resolve     : open|acknowledged -> resolved   (note required)
--   dismiss     : open|acknowledged -> dismissed  (note required; e.g. false alarm)

revoke update on public.alerts from authenticated;
drop policy if exists alerts_update on public.alerts;

create or replace function public.triage_call_alerts(p_call_id uuid, p_action text, p_note text default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_patient uuid;
  v_hospital uuid;
  v_note text := nullif(trim(coalesce(p_note, '')), '');
  v_new public.alert_status;
  v_from public.alert_status[];
  v_ids uuid[];
begin
  if v_uid is null or public.current_app_role() is null then
    raise exception 'not signed in as active staff' using errcode = 'insufficient_privilege';
  end if;

  select c.patient_id, p.hospital_id into v_patient, v_hospital
  from public.calls c join public.patients p on p.id = c.patient_id
  where c.id = p_call_id;

  -- Same message whether the call does not exist or is not visible to this user.
  if v_patient is null or not public.can_access_patient(v_patient) then
    raise exception 'call not found' using errcode = 'insufficient_privilege';
  end if;

  case p_action
    when 'acknowledge' then v_new := 'acknowledged'; v_from := array['open']::public.alert_status[];
    when 'resolve' then v_new := 'resolved'; v_from := array['open', 'acknowledged']::public.alert_status[];
    when 'dismiss' then v_new := 'dismissed'; v_from := array['open', 'acknowledged']::public.alert_status[];
    else raise exception 'unknown action %', p_action using errcode = 'invalid_parameter_value';
  end case;

  if p_action in ('resolve', 'dismiss') and v_note is null then
    raise exception 'a note is required to % an alert', p_action using errcode = 'check_violation';
  end if;
  if v_note is not null and length(v_note) > 2000 then
    raise exception 'note is too long' using errcode = 'check_violation';
  end if;

  with updated as (
    update public.alerts a set
      status = v_new,
      acknowledged_by = case when v_new = 'acknowledged' then v_uid else coalesce(a.acknowledged_by, v_uid) end,
      acknowledged_at = case when v_new = 'acknowledged' then now() else coalesce(a.acknowledged_at, now()) end,
      resolved_by = case when v_new in ('resolved', 'dismissed') then v_uid else a.resolved_by end,
      resolved_at = case when v_new in ('resolved', 'dismissed') then now() else a.resolved_at end
    where a.call_id = p_call_id and a.status = any (v_from)
    returning a.id
  )
  select array_agg(id) into v_ids from updated;

  if v_ids is null then
    raise exception 'no alerts on this call can be %', v_new using errcode = 'check_violation';
  end if;

  if v_note is not null then
    insert into public.alert_notes (alert_id, author_id, body)
    select unnest(v_ids), v_uid, v_note;
  end if;

  insert into public.audit_logs (actor_id, hospital_id, action, table_name, record_id, new_data)
  values (v_uid, v_hospital, 'alert.' || p_action, 'calls', p_call_id::text,
          jsonb_build_object('alert_ids', to_jsonb(v_ids), 'status', v_new, 'note', v_note));

  return coalesce(array_length(v_ids, 1), 0);
end;
$$;

revoke all on function public.triage_call_alerts(uuid, text, text) from public, anon;
grant execute on function public.triage_call_alerts(uuid, text, text) to authenticated;
