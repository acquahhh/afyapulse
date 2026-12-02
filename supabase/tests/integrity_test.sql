-- Schema integrity rules from CLAUDE.md.
-- Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(10);

-- Start from an empty dataset (demo seed is removed inside this transaction only).
truncate public.organizations cascade;
delete from auth.users;

select is((select count(*)::int from information_schema.tables
           where table_schema = 'public' and table_type = 'BASE TABLE'), 23, 'schema has 23 tables');
select is((select count(*)::int from pg_tables where schemaname = 'public' and not rowsecurity), 0,
  'RLS is enabled on every table');
select results_eq('select code from public.languages order by code', $$values ('en'), ('rw')$$,
  'English and Kinyarwanda are seeded');

insert into public.organizations (id, name) values ('a0000000-0000-0000-0000-000000000001', 'Org');
insert into public.hospitals (id, organization_id, name) values
  ('b0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'H1'),
  ('b0000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000001', 'H2');
insert into auth.users (id, email) values ('c0000000-0000-0000-0000-000000000001', 'w@test.local');
insert into public.profiles (id, role, hospital_id, full_name) values
  ('c0000000-0000-0000-0000-000000000001', 'healthcare_worker', 'b0000000-0000-0000-0000-000000000001', 'W');
insert into public.patients (id, hospital_id, full_name, phone, preferred_language) values
  ('d0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000001', 'P1', '+250788000001', 'rw'),
  ('d0000000-0000-0000-0000-000000000002', 'b0000000-0000-0000-0000-000000000002', 'P2', '+250788000002', 'rw');

-- Only one active call per patient
insert into public.calls (id, patient_id, cycle_key, attempt_number, status, language_code, scheduled_for)
  values ('e0000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000001', '2026-W49', 1, 'in_progress', 'rw', now());
select throws_ok(
  $$insert into public.calls (patient_id, cycle_key, attempt_number, status, language_code, scheduled_for)
    values ('d0000000-0000-0000-0000-000000000001', '2026-W49', 2, 'queued', 'rw', now())$$,
  '23505', null, 'only one active call per patient');

-- cycle_key + attempt blocks duplicate weekly calls
select throws_ok(
  $$insert into public.calls (patient_id, cycle_key, attempt_number, status, language_code, scheduled_for)
    values ('d0000000-0000-0000-0000-000000000001', '2026-W49', 1, 'scheduled', 'rw', now())$$,
  '23505', null, 'duplicate weekly call (same cycle_key + attempt) is rejected');

-- Unique webhook event ids
insert into public.webhook_events (provider, event_id, payload) values ('mock', 'evt_1', '{}');
select throws_ok($$insert into public.webhook_events (provider, event_id, payload) values ('mock', 'evt_1', '{}')$$,
  '23505', null, 'repeated webhook event is rejected');

-- Unique (call_id, alert_type)
insert into public.alerts (call_id, patient_id, alert_type, priority)
  values ('e0000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000001', 'urgent_phrase', 'emergency');
select throws_ok(
  $$insert into public.alerts (call_id, patient_id, alert_type, priority)
    values ('e0000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000001', 'urgent_phrase', 'emergency')$$,
  '23505', null, 'duplicate alert for the same call and type is rejected');

-- Alert patient must match the call's patient
select throws_ok(
  $$insert into public.alerts (call_id, patient_id, alert_type, priority)
    values ('e0000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000002', 'side_effects', 'follow_up')$$,
  '23503', null, 'alert cannot point at a different patient than its call');

-- Worker can only be assigned patients in their own hospital
select throws_ok(
  $$insert into public.patient_assignments (patient_id, worker_id)
    values ('d0000000-0000-0000-0000-000000000002', 'c0000000-0000-0000-0000-000000000001')$$,
  '23514', null, 'worker cannot be assigned a patient from another hospital');

-- Voice profile cannot be approved without consent
select throws_ok(
  $$insert into public.voice_profiles (hospital_id, owner_profile_id, language_code, status, approved_at)
    values ('b0000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000001', 'rw', 'approved', now())$$,
  '23514', null, 'voice profile cannot be approved without a consent record');

select * from finish();
rollback;
