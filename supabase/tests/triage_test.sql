-- Alert triage: triage_call_alerts()
begin;
create extension if not exists pgtap with schema extensions;
select plan(15);

truncate public.organizations cascade;
delete from auth.users;

insert into public.organizations (id, name) values ('a0000000-0000-0000-0000-000000000001', 'Org');
insert into public.hospitals (id, organization_id, name) values
  ('b0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'H1'),
  ('b0000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000001', 'H2');
insert into auth.users (id, email) values
  ('c0000000-0000-0000-0000-000000000002', 'admin1@t.local'),
  ('c0000000-0000-0000-0000-000000000003', 'admin2@t.local'),
  ('c0000000-0000-0000-0000-000000000004', 'w1a@t.local');
insert into public.profiles (id, role, hospital_id, full_name) values
  ('c0000000-0000-0000-0000-000000000002', 'hospital_admin', 'b0000000-0000-0000-0000-000000000001', 'Admin 1'),
  ('c0000000-0000-0000-0000-000000000003', 'hospital_admin', 'b0000000-0000-0000-0000-000000000002', 'Admin 2'),
  ('c0000000-0000-0000-0000-000000000004', 'healthcare_worker', 'b0000000-0000-0000-0000-000000000001', 'W1A');
insert into public.patients (id, hospital_id, full_name, phone, preferred_language) values
  ('d0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000001', 'P1', '+250788000001', 'rw');
insert into public.patient_assignments (patient_id, worker_id) values
  ('d0000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000004');
insert into public.calls (id, patient_id, cycle_key, status, language_code, scheduled_for) values
  ('e0000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000001', '2026-W49', 'completed', 'rw', now()),
  ('e0000000-0000-0000-0000-000000000002', 'd0000000-0000-0000-0000-000000000001', '2026-W50', 'completed', 'rw', now());
insert into public.alerts (call_id, patient_id, alert_type, priority) values
  ('e0000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000001', 'medication_access_issue', 'urgent'),
  ('e0000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000001', 'callback_requested', 'urgent'),
  ('e0000000-0000-0000-0000-000000000002', 'd0000000-0000-0000-0000-000000000001', 'appointment_at_risk', 'follow_up');

delete from public.audit_logs; -- ignore the fixture setup above

-- Worker
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c0000000-0000-0000-0000-000000000004","role":"authenticated"}', true);

select throws_ok($$update public.alerts set status = 'resolved'$$, '42501', null, 'direct alert updates are not allowed');
select throws_ok($$select public.triage_call_alerts('e0000000-0000-0000-0000-000000000001', 'resolve', '  ')$$,
  '23514', null, 'resolving needs a note');
select throws_ok($$select public.triage_call_alerts('e0000000-0000-0000-0000-000000000001', 'delete', null)$$,
  '22023', null, 'unknown actions are rejected');
select is(public.triage_call_alerts('e0000000-0000-0000-0000-000000000001', 'acknowledge', 'Called, no answer'), 2,
  'acknowledging updates every open alert on the call');
select results_eq($$select distinct status::text, acknowledged_by from public.alerts where call_id = 'e0000000-0000-0000-0000-000000000001'$$,
  $$values ('acknowledged', 'c0000000-0000-0000-0000-000000000004'::uuid)$$, 'alerts record who acknowledged them');
select throws_ok($$select public.triage_call_alerts('e0000000-0000-0000-0000-000000000001', 'acknowledge', null)$$,
  '23514', null, 'cannot acknowledge twice');
select is(public.triage_call_alerts('e0000000-0000-0000-0000-000000000001', 'resolve', 'Referred to health centre pharmacy'), 2,
  'worker resolves the alerts with a note');
select is((select count(*)::int from public.alert_notes), 4, 'notes are saved on each alert');
select is((select count(*)::int from public.alerts where status = 'open'), 1, 'the other call''s alert stays open');
select throws_ok($$select public.triage_call_alerts('e0000000-0000-0000-0000-000000000001', 'resolve', 'again')$$,
  '23514', null, 'resolved alerts cannot be resolved again');
reset role;

select results_eq(
  $$select action, actor_id, hospital_id from public.audit_logs order by id$$,
  $$values ('alert.acknowledge', 'c0000000-0000-0000-0000-000000000004'::uuid, 'b0000000-0000-0000-0000-000000000001'::uuid),
           ('alert.resolve', 'c0000000-0000-0000-0000-000000000004'::uuid, 'b0000000-0000-0000-0000-000000000001'::uuid)$$,
  'every action is written to the audit log');

-- Admin of another hospital
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c0000000-0000-0000-0000-000000000003","role":"authenticated"}', true);
select throws_ok($$select public.triage_call_alerts('e0000000-0000-0000-0000-000000000002', 'dismiss', 'x')$$,
  '42501', null, 'another hospital''s admin cannot triage');
select is((select count(*)::int from public.audit_logs), 0, 'and cannot read the other hospital''s audit log');
reset role;

-- Own hospital admin
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c0000000-0000-0000-0000-000000000002","role":"authenticated"}', true);
select is(public.triage_call_alerts('e0000000-0000-0000-0000-000000000002', 'dismiss', 'Appointment already moved'), 1,
  'hospital admin can dismiss with a note');
select is((select count(*)::int from public.audit_logs), 3, 'hospital admin sees their hospital''s audit log');
reset role;

select * from finish();
rollback;
