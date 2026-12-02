-- Scheduler and call-result functions.
-- Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(19);

truncate public.organizations cascade;
delete from auth.users;

insert into public.organizations (id, name) values ('a0000000-0000-0000-0000-000000000001', 'Org');
insert into public.hospitals (id, organization_id, name, timezone) values
  ('b0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'H1', 'Africa/Kigali');
insert into auth.users (id, email) values ('c0000000-0000-0000-0000-000000000004', 'w@test.local');
insert into public.profiles (id, role, hospital_id, full_name) values
  ('c0000000-0000-0000-0000-000000000004', 'healthcare_worker', 'b0000000-0000-0000-0000-000000000001', 'W');

-- A: consent + schedule (due). B: schedule, no consent. C: consent revoked.
insert into public.patients (id, hospital_id, full_name, phone, preferred_language) values
  ('d0000000-0000-0000-0000-00000000000a', 'b0000000-0000-0000-0000-000000000001', 'A', '+250788000001', 'rw'),
  ('d0000000-0000-0000-0000-00000000000b', 'b0000000-0000-0000-0000-000000000001', 'B', '+250788000002', 'en'),
  ('d0000000-0000-0000-0000-00000000000c', 'b0000000-0000-0000-0000-000000000001', 'C', '+250788000003', 'en');
insert into public.patient_assignments (patient_id, worker_id) values
  ('d0000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-000000000004');
insert into public.consents (subject, patient_id, consent_type, granted, method, granted_at, revoked_at) values
  ('patient', 'd0000000-0000-0000-0000-00000000000a', 'automated_calls', true, 'written', '2026-01-01', null),
  ('patient', 'd0000000-0000-0000-0000-00000000000c', 'automated_calls', true, 'written', '2026-01-01', '2026-06-01');
insert into public.call_schedules (patient_id, day_of_week, local_time, max_attempts, retry_interval_minutes) values
  ('d0000000-0000-0000-0000-00000000000a', 2, '10:00', 2, 60),
  ('d0000000-0000-0000-0000-00000000000b', 2, '10:00', 2, 60),
  ('d0000000-0000-0000-0000-00000000000c', 2, '10:00', 2, 60);

-- Tuesday 2026-12-01. 07:00 UTC = 09:00 Kigali (before 10:00); 09:00 UTC = 11:00 Kigali.
select is(public.enqueue_due_calls('2026-12-01 07:00+00'), 0, 'nothing is due before the scheduled time');
select is(public.enqueue_due_calls('2026-11-30 09:00+00'), 0, 'nothing is due on the wrong weekday');
select is(public.enqueue_due_calls('2026-12-01 09:00+00'), 1, 'only the consenting patient is scheduled');
select results_eq(
  $$select patient_id, cycle_key, attempt_number, status::text, language_code from public.calls$$,
  $$values ('d0000000-0000-0000-0000-00000000000a'::uuid, '2026-W49', 1::smallint, 'scheduled', 'rw')$$,
  'call uses the ISO week as cycle key and the patient''s language');
select is(public.enqueue_due_calls('2026-12-01 09:30+00'), 0, 'running the scheduler again creates no duplicate');

-- Claiming
select is((select count(*)::int from public.claim_due_calls('2026-12-01 09:00+00', 10)), 1, 'due call is claimed');
select is((select count(*)::int from public.claim_due_calls('2026-12-01 09:00+00', 10)), 0, 'a claimed call is not claimed twice');
select is((select status::text from public.calls), 'queued', 'claimed call is queued');

-- Not answered -> retry after the interval, up to max_attempts (2)
update public.calls set status = 'no_answer', ended_at = '2026-12-01 09:05+00';
select is(public.enqueue_due_calls('2026-12-01 09:30+00'), 0, 'no retry before the retry interval');
select is(public.enqueue_due_calls('2026-12-01 10:10+00'), 1, 'retry is scheduled after the interval');
select is((select max(attempt_number)::int from public.calls), 2, 'retry is attempt 2');
update public.calls set status = 'no_answer', ended_at = '2026-12-01 10:15+00' where attempt_number = 2;
select is(public.enqueue_due_calls('2026-12-01 12:00+00'), 0, 'no more retries after max_attempts');

-- Next week is a new cycle
select is(public.enqueue_due_calls('2026-12-08 09:00+00'), 1, 'next week gets a new call');

-- record_call_result
select lives_ok($$
  select public.record_call_result(jsonb_build_object(
    'call_id', (select id from public.calls where cycle_key = '2026-W50'),
    'status', 'completed',
    'started_at', '2026-12-08 09:01+00', 'ended_at', '2026-12-08 09:04+00', 'duration_seconds', 180,
    'responses', jsonb_build_array(
       jsonb_build_object('question_key', 'med_supply', 'answer_text', 'run_out'),
       jsonb_build_object('question_key', 'med_barrier', 'answer_text', 'cost')),
    'transcript', jsonb_build_object('language_code', 'rw', 'text', 'Ndumva meze neza', 'confidence', 0.9),
    'assessment', jsonb_build_object('extraction', '{}'::jsonb, 'priority', 'urgent',
       'escalate_to_human', true, 'reasons', '["Patient has run out of medication"]'::jsonb, 'engine_version', 'test'),
    'alerts', jsonb_build_array(jsonb_build_object('alert_type', 'medication_access_issue', 'priority', 'urgent'))))
$$, 'call result is saved');
select is((select count(*)::int from public.call_responses), 2, 'answers are saved');
select results_eq($$select alert_type::text, priority::text, assigned_to from public.alerts$$,
  $$values ('medication_access_issue', 'urgent', 'c0000000-0000-0000-0000-000000000004'::uuid)$$,
  'alert is created and routed to the patient''s worker');
select is((select question_template_id is not null from public.call_responses where question_key = 'med_supply'), true,
  'answer is linked to its question template');

-- Saving the same result twice does not duplicate alerts
select public.record_call_result(jsonb_build_object(
  'call_id', (select id from public.calls where cycle_key = '2026-W50'), 'status', 'completed',
  'alerts', jsonb_build_array(jsonb_build_object('alert_type', 'medication_access_issue', 'priority', 'urgent'))));
select is((select count(*)::int from public.alerts), 1, 'repeating a result does not duplicate alerts');

-- Staff cannot run the server functions
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c0000000-0000-0000-0000-000000000004","role":"authenticated"}', true);
select throws_ok($$select public.enqueue_due_calls()$$, '42501', null, 'staff cannot run the scheduler');
reset role;

select * from finish();
rollback;
