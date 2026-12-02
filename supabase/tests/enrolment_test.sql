-- Patient enrolment, reassignment and consent withdrawal.
begin;
create extension if not exists pgtap with schema extensions;
select plan(22);

truncate public.organizations cascade;
delete from auth.users;

insert into public.organizations (id, name) values ('a0000000-0000-0000-0000-000000000001', 'Org');
insert into public.hospitals (id, organization_id, name, timezone) values
  ('b0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'H1', 'Africa/Kigali'),
  ('b0000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000001', 'H2', 'Africa/Kigali');
insert into auth.users (id, email) values
  ('c0000000-0000-0000-0000-000000000002', 'admin1@t.local'),
  ('c0000000-0000-0000-0000-000000000004', 'w1a@t.local'),
  ('c0000000-0000-0000-0000-000000000005', 'w1b@t.local'),
  ('c0000000-0000-0000-0000-000000000006', 'w2@t.local');
insert into public.profiles (id, role, hospital_id, full_name) values
  ('c0000000-0000-0000-0000-000000000002', 'hospital_admin', 'b0000000-0000-0000-0000-000000000001', 'Admin 1'),
  ('c0000000-0000-0000-0000-000000000004', 'healthcare_worker', 'b0000000-0000-0000-0000-000000000001', 'W1A'),
  ('c0000000-0000-0000-0000-000000000005', 'healthcare_worker', 'b0000000-0000-0000-0000-000000000001', 'W1B'),
  ('c0000000-0000-0000-0000-000000000006', 'healthcare_worker', 'b0000000-0000-0000-0000-000000000002', 'W2');

delete from public.audit_logs; -- ignore the fixture setup above

create temp table enrolled (id uuid) on commit drop;
grant all on enrolled to authenticated;

-- Valid enrolment payload (worker 1A, Tuesday 10:00)
create temp table payload (p jsonb) on commit drop;
grant all on payload to authenticated;
insert into payload values ('{
  "full_name": "Aline Uwera", "phone": "+250788555001", "preferred_language": "rw",
  "conditions": ["hypertension", "diabetes"], "worker_id": "c0000000-0000-0000-0000-000000000004",
  "call_day": 2, "call_time": "10:00", "consent_method": "verbal_recorded",
  "consent_calls": true, "consent_recording": false,
  "next_appointment_local": "2026-12-15T09:30",
  "hospital_id": "b0000000-0000-0000-0000-000000000002"
}');

-- Worker cannot enrol
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c0000000-0000-0000-0000-000000000004","role":"authenticated"}', true);
select throws_ok($$select public.enroll_patient((select p from payload))$$, '42501', null, 'workers cannot enrol patients');
reset role;

-- Hospital admin 1
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c0000000-0000-0000-0000-000000000002","role":"authenticated"}', true);

select throws_ok($$select public.enroll_patient((select p || '{"consent_calls": false}' from payload))$$,
  '23514', null, 'enrolment requires consent to automated calls');
select throws_ok($$select public.enroll_patient((select p || '{"conditions": []}' from payload))$$,
  '23514', null, 'enrolment requires at least one condition');
select throws_ok($$select public.enroll_patient((select p || '{"phone": "0788555001"}' from payload))$$,
  '23514', null, 'phone must be in international format');
select throws_ok($$select public.enroll_patient((select p || '{"worker_id": "c0000000-0000-0000-0000-000000000006"}' from payload))$$,
  '23514', null, 'cannot assign a worker from another hospital');
select throws_ok($$select public.enroll_patient((select p || '{"preferred_language": "fr"}' from payload))$$,
  '23503', null, 'language must exist in the languages table');

select lives_ok($$insert into enrolled select public.enroll_patient((select p from payload))$$, 'admin enrols a patient');
reset role;

select is((select hospital_id from public.patients where id = (select id from enrolled)),
  'b0000000-0000-0000-0000-000000000001'::uuid, 'patient goes to the admin''s own hospital, whatever the form says');
select results_eq($$select condition_code from public.patient_conditions order by 1$$,
  $$values ('diabetes'), ('hypertension')$$, 'conditions saved');
select results_eq($$select consent_type::text, recorded_by from public.consents order by 1$$,
  $$values ('automated_calls', 'c0000000-0000-0000-0000-000000000002'::uuid),
           ('data_processing', 'c0000000-0000-0000-0000-000000000002'::uuid)$$,
  'call and data consent recorded by the admin; no recording consent');
select is((select scheduled_at from public.appointments), '2026-12-15 07:30+00'::timestamptz,
  'appointment converted from Kigali time');
select results_eq($$select day_of_week::int, local_time from public.call_schedules$$,
  $$values (2, '10:00'::time)$$, 'weekly call slot saved');
select is((select action from public.audit_logs), 'patient.enrol', 'enrolment is audited');

-- The new patient is picked up by the weekly scheduler
select is(public.enqueue_due_calls('2026-12-01 09:00+00'), 1, 'new patient is called on their weekly slot');

-- Worker 1A sees the patient, 1B does not
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c0000000-0000-0000-0000-000000000005","role":"authenticated"}', true);
select is((select count(*)::int from public.patients), 0, 'worker 1B cannot see the new patient');
select throws_ok($$select public.reassign_patient((select id from enrolled), 'c0000000-0000-0000-0000-000000000005')$$,
  '42501', null, 'workers cannot reassign patients');
reset role;

-- Reassign to worker 1B (open alerts follow)
insert into public.alerts (call_id, patient_id, alert_type, priority, assigned_to)
select c.id, c.patient_id, 'callback_requested', 'follow_up', 'c0000000-0000-0000-0000-000000000004' from public.calls c;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c0000000-0000-0000-0000-000000000002","role":"authenticated"}', true);
select lives_ok($$select public.reassign_patient((select id from enrolled), 'c0000000-0000-0000-0000-000000000005')$$,
  'admin reassigns the patient');
reset role;
select is((select assigned_to from public.alerts), 'c0000000-0000-0000-0000-000000000005'::uuid, 'open alerts move to the new worker');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c0000000-0000-0000-0000-000000000005","role":"authenticated"}', true);
select is((select count(*)::int from public.patients), 1, 'worker 1B now sees the patient');

-- Patient withdraws consent to calls (told worker 1B)
select is(public.withdraw_consent((select id from enrolled), 'automated_calls'), 1, 'worker records consent withdrawal');
reset role;
select is((select status::text from public.calls), 'cancelled', 'pending call is cancelled');
select is(public.enqueue_due_calls('2026-12-08 09:00+00'), 0, 'no more calls after consent is withdrawn');

select * from finish();
rollback;
