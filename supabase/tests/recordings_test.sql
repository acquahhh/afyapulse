-- Recorded prompts: only super admins may change the call script or its audio.
begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

truncate public.organizations cascade;
delete from auth.users;
insert into public.organizations (id, name) values ('a0000000-0000-0000-0000-000000000001', 'Org');
insert into public.hospitals (id, organization_id, name) values
  ('b0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'H1');
insert into auth.users (id, email) values
  ('c0000000-0000-0000-0000-000000000001', 'super@t.local'),
  ('c0000000-0000-0000-0000-000000000002', 'admin1@t.local');
insert into public.profiles (id, role, hospital_id, full_name) values
  ('c0000000-0000-0000-0000-000000000001', 'super_admin', null, 'Super'),
  ('c0000000-0000-0000-0000-000000000002', 'hospital_admin', 'b0000000-0000-0000-0000-000000000001', 'Admin 1');
delete from public.audit_logs;

select is((select count(*)::int from storage.buckets where id = 'prompt-audio' and not public), 1, 'private prompt-audio bucket exists');

-- Hospital admin: no changes
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c0000000-0000-0000-0000-000000000002","role":"authenticated"}', true);
update public.question_templates set prompt_text = 'hacked' where language_code = 'rw' and question_key = 'intro';
select is((select count(*)::int from public.question_templates where prompt_text = 'hacked'), 0, 'hospital admin cannot change the call script');
select throws_ok($$insert into storage.objects (bucket_id, name, owner) values ('prompt-audio', 'rw/intro/x.mp3', auth.uid())$$,
  '42501', null, 'hospital admin cannot upload recordings');
reset role;

-- Super admin
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c0000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
select lives_ok($$update public.question_templates set audio_path = 'rw/intro/intro-1.mp3', needs_review = false
  where language_code = 'rw' and question_key = 'intro'$$, 'super admin sets a recording and marks it checked');
select throws_ok($$update public.question_templates set audio_path = '../../etc/passwd' where language_code = 'rw' and question_key = 'intro'$$,
  '23514', null, 'recording paths are restricted to the expected shape');
select lives_ok($$insert into storage.objects (bucket_id, name, owner) values ('prompt-audio', 'rw/intro/intro-1.mp3', auth.uid())$$,
  'super admin can upload to the bucket');
reset role;

select is((select action from public.audit_logs), 'question.update', 'script changes are audited');
select is((select actor_id from public.audit_logs), 'c0000000-0000-0000-0000-000000000001'::uuid, 'with who made them');

select * from finish();
rollback;
