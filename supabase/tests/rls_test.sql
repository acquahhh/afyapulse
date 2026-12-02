-- RLS proof: two hospitals, three workers, two hospital admins, one super admin.
-- Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(31);

-- Start from an empty dataset (demo seed is removed inside this transaction only).
truncate public.organizations cascade;
delete from auth.users;

-- ---------------------------------------------------------------------------
-- Seed (as the migration owner; RLS does not apply here)
--   Hospital 1: admin1, worker1a (-> patient P1a), worker1b (-> patient P1b)
--   Hospital 2: admin2, worker2  (-> patient P2)
-- ---------------------------------------------------------------------------
insert into public.organizations (id, name) values ('a0000000-0000-0000-0000-000000000001', 'Test Org');
insert into public.hospitals (id, organization_id, name) values
  ('b0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'Hospital One'),
  ('b0000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000001', 'Hospital Two');

insert into auth.users (id, email) values
  ('c0000000-0000-0000-0000-000000000001', 'super@test.local'),
  ('c0000000-0000-0000-0000-000000000002', 'admin1@test.local'),
  ('c0000000-0000-0000-0000-000000000003', 'admin2@test.local'),
  ('c0000000-0000-0000-0000-000000000004', 'worker1a@test.local'),
  ('c0000000-0000-0000-0000-000000000005', 'worker1b@test.local'),
  ('c0000000-0000-0000-0000-000000000006', 'worker2@test.local');

insert into public.profiles (id, role, hospital_id, full_name) values
  ('c0000000-0000-0000-0000-000000000001', 'super_admin', null, 'Super Admin'),
  ('c0000000-0000-0000-0000-000000000002', 'hospital_admin', 'b0000000-0000-0000-0000-000000000001', 'Admin One'),
  ('c0000000-0000-0000-0000-000000000003', 'hospital_admin', 'b0000000-0000-0000-0000-000000000002', 'Admin Two'),
  ('c0000000-0000-0000-0000-000000000004', 'healthcare_worker', 'b0000000-0000-0000-0000-000000000001', 'Worker 1A'),
  ('c0000000-0000-0000-0000-000000000005', 'healthcare_worker', 'b0000000-0000-0000-0000-000000000001', 'Worker 1B'),
  ('c0000000-0000-0000-0000-000000000006', 'healthcare_worker', 'b0000000-0000-0000-0000-000000000002', 'Worker 2');

insert into public.patients (id, hospital_id, full_name, phone, preferred_language) values
  ('d0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000001', 'Patient 1A', '+250788000001', 'rw'),
  ('d0000000-0000-0000-0000-000000000002', 'b0000000-0000-0000-0000-000000000001', 'Patient 1B', '+250788000002', 'en'),
  ('d0000000-0000-0000-0000-000000000003', 'b0000000-0000-0000-0000-000000000002', 'Patient 2',  '+250788000003', 'rw');

insert into public.patient_assignments (patient_id, worker_id) values
  ('d0000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000004'),
  ('d0000000-0000-0000-0000-000000000002', 'c0000000-0000-0000-0000-000000000005'),
  ('d0000000-0000-0000-0000-000000000003', 'c0000000-0000-0000-0000-000000000006');

insert into public.calls (id, patient_id, cycle_key, status, language_code, scheduled_for) values
  ('e0000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000001', '2026-W49', 'completed', 'rw', now()),
  ('e0000000-0000-0000-0000-000000000002', 'd0000000-0000-0000-0000-000000000002', '2026-W49', 'completed', 'en', now()),
  ('e0000000-0000-0000-0000-000000000003', 'd0000000-0000-0000-0000-000000000003', '2026-W49', 'completed', 'rw', now());

insert into public.alerts (id, call_id, patient_id, alert_type, priority) values
  ('f0000000-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000001', 'high_blood_pressure', 'urgent'),
  ('f0000000-0000-0000-0000-000000000002', 'e0000000-0000-0000-0000-000000000002', 'd0000000-0000-0000-0000-000000000002', 'symptom_reported', 'follow_up'),
  ('f0000000-0000-0000-0000-000000000003', 'e0000000-0000-0000-0000-000000000003', 'd0000000-0000-0000-0000-000000000003', 'red_flag_symptom', 'emergency');

-- ---------------------------------------------------------------------------
-- Healthcare worker 1A: only the assigned patient
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c0000000-0000-0000-0000-000000000004","role":"authenticated"}', true);

select results_eq(
  'select id from public.patients',
  $$values ('d0000000-0000-0000-0000-000000000001'::uuid)$$,
  'worker 1A sees only their assigned patient');
select is((select count(*)::int from public.patients where id = 'd0000000-0000-0000-0000-000000000002'), 0,
  'worker 1A cannot see a colleague''s patient in the same hospital');
select is((select count(*)::int from public.patients where id = 'd0000000-0000-0000-0000-000000000003'), 0,
  'worker 1A cannot see a patient in another hospital');
select is((select count(*)::int from public.calls), 1, 'worker 1A sees only calls of their patient');
select is((select count(*)::int from public.alerts), 1, 'worker 1A sees only alerts of their patient');
select is((select count(*)::int from public.hospitals), 1, 'worker 1A sees only their own hospital');

select lives_ok(
  $$select public.triage_call_alerts('e0000000-0000-0000-0000-000000000001', 'acknowledge', null)$$,
  'worker 1A can acknowledge their patient''s alert');
select throws_ok(
  $$select public.triage_call_alerts('e0000000-0000-0000-0000-000000000002', 'resolve', 'done')$$,
  '42501', null, 'worker 1A cannot triage a colleague''s alert');
select throws_ok(
  $$update public.alerts set priority = 'routine' where id = 'f0000000-0000-0000-0000-000000000001'$$,
  '42501', null, 'worker 1A cannot change an alert''s priority (set only by the risk engine)');
select throws_ok(
  $$insert into public.patients (hospital_id, full_name, phone, preferred_language)
    values ('b0000000-0000-0000-0000-000000000001', 'X', '+250788000099', 'en')$$,
  '42501', null, 'worker 1A cannot enrol patients');
select throws_ok(
  $$insert into public.calls (patient_id, cycle_key, language_code, scheduled_for)
    values ('d0000000-0000-0000-0000-000000000001', '2026-W50', 'rw', now())$$,
  '42501', null, 'worker 1A cannot write call records');
select throws_ok(
  $$update public.profiles set role = 'super_admin' where id = 'c0000000-0000-0000-0000-000000000004'$$,
  '42501', null, 'worker 1A cannot promote themselves');
reset role;

select is((select status::text from public.alerts where id = 'f0000000-0000-0000-0000-000000000002'), 'open',
  'colleague''s alert is unchanged');

-- ---------------------------------------------------------------------------
-- Healthcare worker 2 (other hospital)
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c0000000-0000-0000-0000-000000000006","role":"authenticated"}', true);
select results_eq('select id from public.patients',
  $$values ('d0000000-0000-0000-0000-000000000003'::uuid)$$, 'worker 2 sees only their assigned patient');
reset role;

-- ---------------------------------------------------------------------------
-- Hospital admin 1: whole of hospital 1, nothing of hospital 2
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c0000000-0000-0000-0000-000000000002","role":"authenticated"}', true);

select results_eq('select id from public.patients order by id',
  $$values ('d0000000-0000-0000-0000-000000000001'::uuid), ('d0000000-0000-0000-0000-000000000002'::uuid)$$,
  'admin 1 sees all patients of hospital 1');
select is((select count(*)::int from public.patients where hospital_id = 'b0000000-0000-0000-0000-000000000002'), 0,
  'admin 1 sees no patients of hospital 2');
select results_eq('select id from public.hospitals',
  $$values ('b0000000-0000-0000-0000-000000000001'::uuid)$$, 'admin 1 sees only hospital 1');
select is((select count(*)::int from public.alerts), 2, 'admin 1 sees alerts of hospital 1 only');
select is((select count(*)::int from public.profiles), 3, 'admin 1 sees only staff of hospital 1');
select lives_ok(
  $$insert into public.patients (hospital_id, full_name, phone, preferred_language)
    values ('b0000000-0000-0000-0000-000000000001', 'New 1', '+250788000011', 'en')$$,
  'admin 1 can enrol a patient in hospital 1');
select throws_ok(
  $$insert into public.patients (hospital_id, full_name, phone, preferred_language)
    values ('b0000000-0000-0000-0000-000000000002', 'New 2', '+250788000012', 'en')$$,
  '42501', null, 'admin 1 cannot enrol a patient in hospital 2');
select throws_ok(
  $$update public.profiles set role = 'super_admin' where id = 'c0000000-0000-0000-0000-000000000002'$$,
  '42501', null, 'admin 1 cannot promote themselves to super admin');
reset role;

-- ---------------------------------------------------------------------------
-- Hospital admin 2
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c0000000-0000-0000-0000-000000000003","role":"authenticated"}', true);
select results_eq('select id from public.patients',
  $$values ('d0000000-0000-0000-0000-000000000003'::uuid)$$, 'admin 2 sees only hospital 2 patients');
select is((select count(*)::int from public.alerts), 1, 'admin 2 sees only hospital 2 alerts');
reset role;

-- ---------------------------------------------------------------------------
-- Super admin: everything
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c0000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
select is((select count(*)::int from public.patients), 4, 'super admin sees all patients (incl. the one admin 1 enrolled)');
select is((select count(*)::int from public.hospitals), 2, 'super admin sees both hospitals');
select is((select count(*)::int from public.alerts), 3, 'super admin sees all alerts');
select is((select count(*)::int from public.profiles), 6, 'super admin sees all staff');
reset role;

-- ---------------------------------------------------------------------------
-- Anonymous and unknown users: nothing
-- ---------------------------------------------------------------------------
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select throws_ok('select * from public.patients', '42501', null, 'anon cannot read patients');
reset role;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c0000000-0000-0000-0000-0000000000ff","role":"authenticated"}', true);
select is((select count(*)::int from public.patients), 0, 'a signed-in user with no profile sees no patients');
select is((select count(*)::int from public.languages), 2, 'reference data (languages) is readable by staff');
reset role;

select * from finish();
rollback;
