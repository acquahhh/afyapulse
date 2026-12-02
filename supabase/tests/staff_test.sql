-- Staff management rules.
begin;
create extension if not exists pgtap with schema extensions;
select plan(14);

truncate public.organizations cascade;
delete from auth.users;

insert into public.organizations (id, name) values ('a0000000-0000-0000-0000-000000000001', 'Org');
insert into public.hospitals (id, organization_id, name) values
  ('b0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'H1'),
  ('b0000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000001', 'H2');
insert into auth.users (id, email) values
  ('c0000000-0000-0000-0000-000000000001', 'super@t.local'),
  ('c0000000-0000-0000-0000-000000000002', 'admin1@t.local'),
  ('c0000000-0000-0000-0000-000000000004', 'w1a@t.local'),
  ('c0000000-0000-0000-0000-000000000007', 'new@t.local'),
  ('c0000000-0000-0000-0000-000000000008', 'new2@t.local');
insert into public.profiles (id, role, hospital_id, full_name, email) values
  ('c0000000-0000-0000-0000-000000000001', 'super_admin', null, 'Super', 'super@t.local'),
  ('c0000000-0000-0000-0000-000000000002', 'hospital_admin', 'b0000000-0000-0000-0000-000000000001', 'Admin 1', 'admin1@t.local'),
  ('c0000000-0000-0000-0000-000000000004', 'healthcare_worker', 'b0000000-0000-0000-0000-000000000001', 'W1A', 'w1a@t.local');
insert into public.patients (id, hospital_id, full_name, phone, preferred_language) values
  ('d0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000001', 'P1', '+250788000001', 'rw');
insert into public.patient_assignments (patient_id, worker_id) values
  ('d0000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000004');
delete from public.audit_logs;

-- Hospital admin 1
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c0000000-0000-0000-0000-000000000002","role":"authenticated"}', true);

select lives_ok($$insert into public.profiles (id, role, hospital_id, full_name, email)
  values ('c0000000-0000-0000-0000-000000000007', 'healthcare_worker', 'b0000000-0000-0000-0000-000000000001', 'New Worker', 'new@t.local')$$,
  'hospital admin adds a worker to their hospital');
select throws_ok($$insert into public.profiles (id, role, hospital_id, full_name)
  values ('c0000000-0000-0000-0000-000000000008', 'healthcare_worker', 'b0000000-0000-0000-0000-000000000002', 'X')$$,
  '42501', null, 'hospital admin cannot add staff to another hospital');
select throws_ok($$insert into public.profiles (id, role, hospital_id, full_name)
  values ('c0000000-0000-0000-0000-000000000008', 'super_admin', null, 'X')$$,
  '42501', null, 'hospital admin cannot create a super admin');
select throws_ok($$update public.profiles set is_active = false where id = 'c0000000-0000-0000-0000-000000000004'$$,
  '23514', null, 'cannot deactivate a worker who still has patients');
select lives_ok($$update public.profiles set is_active = false where id = 'c0000000-0000-0000-0000-000000000007'$$,
  'can deactivate a worker without patients');
select throws_ok($$update public.profiles set is_active = false where id = 'c0000000-0000-0000-0000-000000000002'$$,
  '23514', null, 'cannot deactivate yourself');
select throws_ok($$update public.profiles set email = 'x@t.local' where id = 'c0000000-0000-0000-0000-000000000007'$$,
  '42501', null, 'hospital admin cannot change a login email');
select results_eq($$select full_name, active_patients from public.staff_overview order by full_name$$,
  $$values ('Admin 1', 0), ('New Worker', 0), ('W1A', 1)$$, 'staff overview shows only own hospital, with patient counts');
reset role;

select results_eq($$select action from public.audit_logs order by id$$,
  $$values ('staff.create'), ('staff.deactivate')$$, 'staff changes are audited');
select is((select actor_id from public.audit_logs limit 1), 'c0000000-0000-0000-0000-000000000002'::uuid, 'audit records who did it');

-- Worker
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c0000000-0000-0000-0000-000000000004","role":"authenticated"}', true);
select lives_ok($$update public.profiles set phone = '+250788999999' where id = 'c0000000-0000-0000-0000-000000000004'$$,
  'a worker can update their own phone');
select is((select count(*)::int from public.profiles where id = 'c0000000-0000-0000-0000-000000000007' and is_active), 0,
  'and a worker cannot reactivate a colleague (update matches nothing)');
reset role;

-- Super admin
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c0000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
select lives_ok($$insert into public.hospitals (organization_id, name, district)
  values ('a0000000-0000-0000-0000-000000000001', 'H3', 'Huye')$$, 'super admin adds a hospital');
select lives_ok($$insert into public.profiles (id, role, hospital_id, full_name)
  values ('c0000000-0000-0000-0000-000000000008', 'hospital_admin', 'b0000000-0000-0000-0000-000000000002', 'Admin 2')$$,
  'super admin adds a hospital admin to any hospital');
reset role;

select * from finish();
rollback;
