-- Slice 5: patient enrolment and care settings.
--   enroll_patient(jsonb)               hospital admin (own hospital) or super admin
--   reassign_patient(patient, worker)   hospital admin of the patient's hospital or super admin
--   withdraw_consent(patient, type)     anyone with access to the patient (the patient may tell any of them)
-- Every function checks permissions itself (security definer) and writes an audit log entry.

-- ---------------------------------------------------------------------------
-- enroll_patient
-- p: {
--   hospital_id?        (super admin only; hospital admins always use their own hospital)
--   full_name, phone, preferred_language, medical_record_number?, date_of_birth?, sex?,
--   conditions: ["hypertension", ...],
--   worker_id,
--   call_day (0-6, 0 = Sunday), call_time ("HH:MM"),
--   consent_method ("verbal_recorded" | "written" | "digital"),
--   consent_calls (must be true), consent_recording (bool),
--   next_appointment_local? ("YYYY-MM-DDTHH:MM", hospital local time)
-- }
-- ---------------------------------------------------------------------------
create or replace function public.enroll_patient(p jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_role public.app_role := public.current_app_role();
  v_hospital uuid;
  v_tz text;
  v_patient uuid;
  v_conditions text[];
begin
  if v_role = 'hospital_admin' then
    v_hospital := public.current_hospital_id();
  elsif v_role = 'super_admin' then
    v_hospital := (p->>'hospital_id')::uuid;
  else
    raise exception 'only hospital admins can enrol patients' using errcode = 'insufficient_privilege';
  end if;

  select timezone into v_tz from public.hospitals where id = v_hospital and is_active;
  if v_tz is null then
    raise exception 'hospital not found' using errcode = 'invalid_parameter_value';
  end if;

  if coalesce((p->>'consent_calls')::boolean, false) is not true then
    raise exception 'the patient must agree to automated calls before enrolment' using errcode = 'check_violation';
  end if;

  select array_agg(distinct c) into v_conditions
  from jsonb_array_elements_text(coalesce(p->'conditions', '[]'::jsonb)) c;
  if v_conditions is null then
    raise exception 'choose at least one condition' using errcode = 'check_violation';
  end if;

  insert into public.patients (hospital_id, medical_record_number, full_name, phone, preferred_language, date_of_birth, sex)
  values (v_hospital, nullif(trim(p->>'medical_record_number'), ''), trim(p->>'full_name'), p->>'phone',
          p->>'preferred_language', nullif(p->>'date_of_birth', '')::date, nullif(p->>'sex', ''))
  returning id into v_patient;

  insert into public.patient_conditions (patient_id, condition_code)
  select v_patient, unnest(v_conditions);

  -- Trigger check_patient_assignment() rejects workers from another hospital.
  insert into public.patient_assignments (patient_id, worker_id) values (v_patient, (p->>'worker_id')::uuid);

  insert into public.consents (subject, patient_id, consent_type, granted, method, recorded_by)
  values ('patient', v_patient, 'automated_calls', true, p->>'consent_method', v_uid),
         ('patient', v_patient, 'data_processing', true, p->>'consent_method', v_uid);
  if coalesce((p->>'consent_recording')::boolean, false) then
    insert into public.consents (subject, patient_id, consent_type, granted, method, recorded_by)
    values ('patient', v_patient, 'call_recording', true, p->>'consent_method', v_uid);
  end if;

  insert into public.call_schedules (patient_id, day_of_week, local_time)
  values (v_patient, (p->>'call_day')::smallint, (p->>'call_time')::time);

  if nullif(p->>'next_appointment_local', '') is not null then
    insert into public.appointments (patient_id, scheduled_at)
    values (v_patient, ((p->>'next_appointment_local')::timestamp at time zone v_tz));
  end if;

  insert into public.audit_logs (actor_id, hospital_id, action, table_name, record_id, new_data)
  values (v_uid, v_hospital, 'patient.enrol', 'patients', v_patient::text,
          jsonb_build_object('conditions', to_jsonb(v_conditions), 'worker_id', p->>'worker_id',
                             'consent_recording', coalesce((p->>'consent_recording')::boolean, false)));
  return v_patient;
end;
$$;

-- ---------------------------------------------------------------------------
-- reassign_patient: new worker for the patient and their unresolved alerts
-- ---------------------------------------------------------------------------
create or replace function public.reassign_patient(p_patient_id uuid, p_worker_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_hospital uuid;
  v_old uuid;
begin
  select hospital_id into v_hospital from public.patients where id = p_patient_id;
  if v_hospital is null or not (public.is_super_admin() or public.is_hospital_admin_of(v_hospital)) then
    raise exception 'patient not found' using errcode = 'insufficient_privilege';
  end if;

  select worker_id into v_old from public.patient_assignments
  where patient_id = p_patient_id and is_active order by assigned_at limit 1;
  if v_old = p_worker_id then
    return;
  end if;

  update public.patient_assignments set is_active = false, ended_at = now()
  where patient_id = p_patient_id and is_active;
  insert into public.patient_assignments (patient_id, worker_id) values (p_patient_id, p_worker_id);

  update public.alerts set assigned_to = p_worker_id
  where patient_id = p_patient_id and status in ('open', 'acknowledged');

  insert into public.audit_logs (actor_id, hospital_id, action, table_name, record_id, old_data, new_data)
  values (v_uid, v_hospital, 'patient.reassign', 'patients', p_patient_id::text,
          jsonb_build_object('worker_id', v_old), jsonb_build_object('worker_id', p_worker_id));
end;
$$;

-- ---------------------------------------------------------------------------
-- withdraw_consent: the patient said no. Withdrawing automated_calls stops the
-- scheduler and cancels calls that have not started yet.
-- ---------------------------------------------------------------------------
create or replace function public.withdraw_consent(p_patient_id uuid, p_consent_type public.consent_type)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_hospital uuid;
  v_count integer;
begin
  select hospital_id into v_hospital from public.patients where id = p_patient_id;
  if v_hospital is null or not public.can_access_patient(p_patient_id) then
    raise exception 'patient not found' using errcode = 'insufficient_privilege';
  end if;

  update public.consents set revoked_at = now()
  where patient_id = p_patient_id and consent_type = p_consent_type and granted and revoked_at is null;
  get diagnostics v_count = row_count;
  if v_count = 0 then
    raise exception 'no active % consent to withdraw', p_consent_type using errcode = 'check_violation';
  end if;

  if p_consent_type = 'automated_calls' then
    update public.calls set status = 'cancelled', failure_reason = 'consent_withdrawn'
    where patient_id = p_patient_id and status = 'scheduled';
  end if;

  insert into public.audit_logs (actor_id, hospital_id, action, table_name, record_id, new_data)
  values (v_uid, v_hospital, 'consent.withdraw', 'patients', p_patient_id::text,
          jsonb_build_object('consent_type', p_consent_type));
  return v_count;
end;
$$;

revoke all on function public.enroll_patient(jsonb) from public, anon;
revoke all on function public.reassign_patient(uuid, uuid) from public, anon;
revoke all on function public.withdraw_consent(uuid, public.consent_type) from public, anon;
grant execute on function public.enroll_patient(jsonb) to authenticated;
grant execute on function public.reassign_patient(uuid, uuid) to authenticated;
grant execute on function public.withdraw_consent(uuid, public.consent_type) to authenticated;
