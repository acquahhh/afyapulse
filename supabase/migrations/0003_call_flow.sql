-- Slice 3: automated weekly check-in calls.
--   * appointment + medication-access questions (English, Kinyarwanda)
--   * call recording consent, new alert types
--   * enqueue_due_calls()  : weekly scheduler (idempotent, consent-gated, with retries)
--   * claim_due_calls()    : hands due calls to the call engine without double-processing
--   * record_call_result() : saves a finished call atomically
-- All three functions are for the server (service_role) only.

alter type public.consent_type add value if not exists 'call_recording';
alter type public.alert_type add value if not exists 'appointment_at_risk';
alter type public.alert_type add value if not exists 'medication_access_issue';
alter type public.alert_type add value if not exists 'manual_review';

alter table public.calls add column recording_url text;

-- ---------------------------------------------------------------------------
-- Question templates: how each question is answered
-- ---------------------------------------------------------------------------
alter table public.question_templates
  add column answer_type text not null default 'dtmf'
    check (answer_type in ('dtmf', 'voice', 'say')),
  -- keypad digit -> stored value, e.g. {"1": "will_attend", "2": "will_not_attend"}
  add column options jsonb not null default '{}'::jsonb check (jsonb_typeof(options) = 'object'),
  -- true until a native speaker has checked the wording
  add column needs_review boolean not null default false;

insert into public.question_templates (condition_code, language_code, question_key, sort_order, answer_type, options, needs_review, prompt_text) values
-- English ------------------------------------------------------------------
(null, 'en', 'intro', 10, 'dtmf', '{"1":"continue","2":"stop"}', false,
 'Hello, this is AfyaPulse calling for {hospital_name} for your weekly health check-in. Press 1 to continue, or press 2 to end the call.'),
(null, 'en', 'med_adherence', 20, 'dtmf', '{"1":"taken_all","2":"missed_some","3":"missed_most","4":"stopped"}', false,
 'In the past week, did you take your medicine every day? Press 1 if you took it every day. Press 2 if you missed a few days. Press 3 if you missed most days. Press 4 if you stopped taking it.'),
(null, 'en', 'med_supply', 30, 'dtmf', '{"1":"enough","2":"running_low","3":"run_out"}', false,
 'Do you have enough medicine until your next visit? Press 1 if you have enough. Press 2 if it is running low. Press 3 if it has run out.'),
(null, 'en', 'med_barrier', 40, 'dtmf', '{"1":"cost","2":"out_of_stock","3":"distance","4":"insurance","5":"other"}', false,
 'What makes it hard to get your medicine? Press 1 for cost. Press 2 if the pharmacy does not have it. Press 3 if it is too far. Press 4 for insurance. Press 5 for another reason.'),
(null, 'en', 'appointment', 50, 'dtmf', '{"1":"will_attend","2":"will_not_attend","3":"unsure"}', false,
 'Your next appointment is on {appointment_date}. Will you be able to come? Press 1 for yes. Press 2 for no. Press 3 if you are not sure.'),
(null, 'en', 'appointment_barrier', 60, 'dtmf', '{"1":"transport","2":"cost","3":"work_or_family","4":"feeling_better","5":"other"}', false,
 'What might stop you from coming? Press 1 for transport. Press 2 for money. Press 3 for work or family. Press 4 if you feel better. Press 5 for another reason.'),
(null, 'en', 'wellbeing', 70, 'voice', '{}', false,
 'After the beep, please tell us how you have been feeling this week, including any new problems or side effects from your medicine. Press the hash key when you finish.'),
(null, 'en', 'callback', 80, 'dtmf', '{"1":"yes","2":"no"}', false,
 'Would you like a health worker to call you back? Press 1 for yes. Press 2 for no.'),
(null, 'en', 'closing', 90, 'say', '{}', false,
 'Thank you. Your answers will be shared with your health workers at {hospital_name}. If you feel very unwell, go to the nearest health facility or call 912.'),
-- Kinyarwanda (DRAFT: must be checked by a native speaker before live use) --
(null, 'rw', 'intro', 10, 'dtmf', '{"1":"continue","2":"stop"}', true,
 'Muraho, iyi ni AfyaPulse ihamagara mu izina rya {hospital_name} kugira ngo tumenye uko mumerewe muri iki cyumweru. Kanda 1 kugira ngo dukomeze, cyangwa ukande 2 kugira ngo uhagarike.'),
(null, 'rw', 'med_adherence', 20, 'dtmf', '{"1":"taken_all","2":"missed_some","3":"missed_most","4":"stopped"}', true,
 'Mu cyumweru gishize, wafashe imiti yawe buri munsi? Kanda 1 niba warayifashe buri munsi. Kanda 2 niba wasibye iminsi mike. Kanda 3 niba wasibye iminsi myinshi. Kanda 4 niba warahagaritse kuyifata.'),
(null, 'rw', 'med_supply', 30, 'dtmf', '{"1":"enough","2":"running_low","3":"run_out"}', true,
 'Ufite imiti ihagije kugeza igihe uzasubira kwa muganga? Kanda 1 niba ihagije. Kanda 2 niba iri hafi gushira. Kanda 3 niba yashize.'),
(null, 'rw', 'med_barrier', 40, 'dtmf', '{"1":"cost","2":"out_of_stock","3":"distance","4":"insurance","5":"other"}', true,
 'Ni iki gituma bigorana kubona imiti? Kanda 1 ku mafaranga. Kanda 2 niba farumasi itayifite. Kanda 3 niba ari kure. Kanda 4 ku bwishingizi. Kanda 5 ku yindi mpamvu.'),
(null, 'rw', 'appointment', 50, 'dtmf', '{"1":"will_attend","2":"will_not_attend","3":"unsure"}', true,
 'Gahunda yawe itaha kwa muganga ni ku itariki {appointment_date}. Uzashobora kuza? Kanda 1 niba uzaza. Kanda 2 niba utazaza. Kanda 3 niba utabizi neza.'),
(null, 'rw', 'appointment_barrier', 60, 'dtmf', '{"1":"transport","2":"cost","3":"work_or_family","4":"feeling_better","5":"other"}', true,
 'Ni iki gishobora kukubuza kuza? Kanda 1 ku rugendo. Kanda 2 ku mafaranga. Kanda 3 ku kazi cyangwa umuryango. Kanda 4 niba wumva umeze neza. Kanda 5 ku yindi mpamvu.'),
(null, 'rw', 'wellbeing', 70, 'voice', '{}', true,
 'Nyuma y''ijwi, tubwire uko wumvise umeze muri iki cyumweru, harimo ibibazo bishya cyangwa ingaruka z''imiti. Kanda diyezi urangije.'),
(null, 'rw', 'callback', 80, 'dtmf', '{"1":"yes","2":"no"}', true,
 'Wifuza ko umukozi w''ubuzima aguhamagara? Kanda 1 kuri yego. Kanda 2 kuri oya.'),
(null, 'rw', 'closing', 90, 'say', '{}', true,
 'Murakoze. Ibisubizo byanyu bizagezwa ku bakozi b''ubuzima ba {hospital_name}. Niba wumva urembye cyane, jya ku kigo nderabuzima kiri hafi cyangwa uhamagare 912.');

-- ---------------------------------------------------------------------------
-- Scheduler: create this week's calls for patients who are due
-- ---------------------------------------------------------------------------
-- A patient is due when: active, has a granted & unrevoked automated_calls consent,
-- has an active schedule, and (unless p_ignore_schedule, for local testing) the
-- schedule's weekday/time has passed in the hospital's timezone.
-- Attempt 1 is created once per ISO week (cycle_key). A retry (attempt n+1) is created
-- when the latest attempt was not answered, the retry interval has passed, and
-- max_attempts is not reached. Unique constraints make every run safe to repeat.
create or replace function public.enqueue_due_calls(
  p_now timestamptz default now(),
  p_ignore_schedule boolean default false
) returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_first integer;
  v_retry integer;
begin
  with due as (
    select p.id as patient_id, s.id as schedule_id, s.max_attempts, s.retry_interval_minutes,
           p.preferred_language,
           to_char(p_now at time zone h.timezone, 'IYYY-"W"IW') as cycle_key
    from public.patients p
    join public.hospitals h on h.id = p.hospital_id and h.is_active
    join public.call_schedules s on s.patient_id = p.id and s.is_active
    where p.status = 'active'
      and exists (
        select 1 from public.consents c
        where c.patient_id = p.id and c.subject = 'patient'
          and c.consent_type = 'automated_calls' and c.granted and c.revoked_at is null)
      and (
        p_ignore_schedule
        or (extract(dow from p_now at time zone h.timezone) = s.day_of_week
            and (p_now at time zone h.timezone)::time >= s.local_time)
      )
  )
  insert into public.calls (patient_id, schedule_id, cycle_key, attempt_number, status, language_code, scheduled_for)
  select d.patient_id, d.schedule_id, d.cycle_key, 1, 'scheduled', d.preferred_language, p_now
  from due d
  where not exists (select 1 from public.calls c where c.patient_id = d.patient_id and c.cycle_key = d.cycle_key)
  on conflict do nothing;
  get diagnostics v_first = row_count;

  with due as (
    select p.id as patient_id, s.id as schedule_id, s.max_attempts, s.retry_interval_minutes,
           p.preferred_language,
           to_char(p_now at time zone h.timezone, 'IYYY-"W"IW') as cycle_key
    from public.patients p
    join public.hospitals h on h.id = p.hospital_id and h.is_active
    join public.call_schedules s on s.patient_id = p.id and s.is_active
    where p.status = 'active'
      and exists (
        select 1 from public.consents c
        where c.patient_id = p.id and c.subject = 'patient'
          and c.consent_type = 'automated_calls' and c.granted and c.revoked_at is null)
  ),
  latest as (
    select distinct on (c.patient_id) c.patient_id, c.cycle_key, c.attempt_number, c.status,
           coalesce(c.ended_at, c.updated_at) as finished_at
    from public.calls c
    join due d on d.patient_id = c.patient_id and d.cycle_key = c.cycle_key
    order by c.patient_id, c.attempt_number desc
  )
  insert into public.calls (patient_id, schedule_id, cycle_key, attempt_number, status, language_code, scheduled_for)
  select d.patient_id, d.schedule_id, d.cycle_key, l.attempt_number + 1, 'scheduled', d.preferred_language, p_now
  from due d
  join latest l on l.patient_id = d.patient_id
  where l.status in ('no_answer', 'busy', 'failed')
    and l.attempt_number < d.max_attempts
    and l.finished_at + make_interval(mins => d.retry_interval_minutes) <= p_now
  on conflict do nothing;
  get diagnostics v_retry = row_count;

  return v_first + v_retry;
end;
$$;

-- ---------------------------------------------------------------------------
-- Claim due calls for processing (scheduled -> queued). SKIP LOCKED means two
-- runners never take the same call.
-- ---------------------------------------------------------------------------
create or replace function public.claim_due_calls(p_now timestamptz default now(), p_limit integer default 50)
returns setof uuid
language sql
security definer
set search_path = ''
as $$
  update public.calls c
  set status = 'queued'
  where c.id in (
    select id from public.calls
    where status = 'scheduled' and scheduled_for <= p_now
    order by scheduled_for
    limit p_limit
    for update skip locked)
    and not exists (
      select 1 from public.calls a
      where a.patient_id = c.patient_id and a.status in ('queued', 'ringing', 'in_progress'))
  returning c.id;
$$;

-- ---------------------------------------------------------------------------
-- Save a finished call in one transaction.
-- p_result: {
--   call_id, status, provider_call_id, started_at, ended_at, duration_seconds,
--   failure_reason, recording_url,
--   responses: [{question_key, answer_text}],
--   transcript: {language_code, text, confidence} | null,
--   assessment: {extraction, priority, escalate_to_human, reasons, engine_version} | null,
--   alerts: [{alert_type, priority}]
-- }
-- ---------------------------------------------------------------------------
create or replace function public.record_call_result(p_result jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_call public.calls%rowtype;
  v_call_id uuid := (p_result->>'call_id')::uuid;
  v_assigned uuid;
begin
  select * into v_call from public.calls where id = v_call_id for update;
  if not found then
    raise exception 'call % not found', v_call_id;
  end if;

  update public.calls set
    status = (p_result->>'status')::public.call_status,
    provider_call_id = coalesce(p_result->>'provider_call_id', provider_call_id),
    started_at = (p_result->>'started_at')::timestamptz,
    ended_at = (p_result->>'ended_at')::timestamptz,
    duration_seconds = (p_result->>'duration_seconds')::int,
    failure_reason = p_result->>'failure_reason',
    recording_url = p_result->>'recording_url'
  where id = v_call_id;

  insert into public.call_responses (call_id, question_template_id, question_key, answer_text)
  select v_call_id, qt.id, r->>'question_key', r->>'answer_text'
  from jsonb_array_elements(coalesce(p_result->'responses', '[]'::jsonb)) r
  left join public.question_templates qt
    on qt.question_key = r->>'question_key' and qt.language_code = v_call.language_code
   and qt.condition_code is null and qt.is_active
  on conflict (call_id, question_key) do update set answer_text = excluded.answer_text;

  if jsonb_typeof(p_result->'transcript') = 'object' then
    insert into public.call_transcripts (call_id, language_code, transcript, confidence)
    values (v_call_id, p_result->'transcript'->>'language_code', p_result->'transcript'->>'text',
            (p_result->'transcript'->>'confidence')::numeric)
    on conflict (call_id) do update set transcript = excluded.transcript, confidence = excluded.confidence;
  end if;

  if jsonb_typeof(p_result->'assessment') = 'object' then
    insert into public.risk_assessments (call_id, extraction, priority, escalate_to_human, reasons, engine_version)
    values (v_call_id,
            p_result->'assessment'->'extraction',
            (p_result->'assessment'->>'priority')::public.risk_priority,
            (p_result->'assessment'->>'escalate_to_human')::boolean,
            coalesce(p_result->'assessment'->'reasons', '[]'::jsonb),
            p_result->'assessment'->>'engine_version')
    on conflict (call_id) do nothing;
  end if;

  -- Route alerts to the patient's (first) active worker.
  select a.worker_id into v_assigned
  from public.patient_assignments a
  where a.patient_id = v_call.patient_id and a.is_active
  order by a.assigned_at
  limit 1;

  insert into public.alerts (call_id, patient_id, alert_type, priority, assigned_to)
  select v_call_id, v_call.patient_id, (a->>'alert_type')::public.alert_type,
         (a->>'priority')::public.risk_priority, v_assigned
  from jsonb_array_elements(coalesce(p_result->'alerts', '[]'::jsonb)) a
  on conflict (call_id, alert_type) do nothing;
end;
$$;

revoke all on function public.enqueue_due_calls(timestamptz, boolean) from public, anon, authenticated;
revoke all on function public.claim_due_calls(timestamptz, integer) from public, anon, authenticated;
revoke all on function public.record_call_result(jsonb) from public, anon, authenticated;
grant execute on function public.enqueue_due_calls(timestamptz, boolean) to service_role;
grant execute on function public.claim_due_calls(timestamptz, integer) to service_role;
grant execute on function public.record_call_result(jsonb) to service_role;
