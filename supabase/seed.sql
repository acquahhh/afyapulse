-- LOCAL DEVELOPMENT ONLY. Loaded by `supabase db reset`; never run against production.
-- Every demo account uses the password: AfyaPulse-dev-2026
--   super@afyapulse.test     super admin
--   admin1@afyapulse.test    hospital admin, Kigali Central
--   admin2@afyapulse.test    hospital admin, Musanze District
--   worker1a@afyapulse.test  worker, Kigali Central (2 patients)
--   worker1b@afyapulse.test  worker, Kigali Central (1 patient)
--   worker2@afyapulse.test   worker, Musanze District (1 patient)

do $$
declare
  u record;
begin
  for u in
    select * from (values
      ('c0000000-0000-0000-0000-000000000001'::uuid, 'super@afyapulse.test'),
      ('c0000000-0000-0000-0000-000000000002'::uuid, 'admin1@afyapulse.test'),
      ('c0000000-0000-0000-0000-000000000003'::uuid, 'admin2@afyapulse.test'),
      ('c0000000-0000-0000-0000-000000000004'::uuid, 'worker1a@afyapulse.test'),
      ('c0000000-0000-0000-0000-000000000005'::uuid, 'worker1b@afyapulse.test'),
      ('c0000000-0000-0000-0000-000000000006'::uuid, 'worker2@afyapulse.test')
    ) as t(id, email)
  loop
    insert into auth.users (
      instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, recovery_token, email_change, email_change_token_new,
      email_change_token_current, phone_change, phone_change_token, reauthentication_token
    ) values (
      '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.email,
      extensions.crypt('AfyaPulse-dev-2026', extensions.gen_salt('bf')), now(),
      '{"provider":"email","providers":["email"]}', '{}', now(), now(),
      '', '', '', '', '', '', '', ''
    );
    insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    values (gen_random_uuid(), u.id, u.id::text,
            jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true),
            'email', now(), now(), now());
  end loop;
end;
$$;

insert into public.organizations (id, name) values ('a0000000-0000-0000-0000-000000000001', 'AfyaPulse Demo Network');

insert into public.hospitals (id, organization_id, name, district) values
  ('b0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'Kigali Central Hospital', 'Nyarugenge'),
  ('b0000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000001', 'Musanze District Hospital', 'Musanze');

insert into public.profiles (id, role, hospital_id, full_name, email) values
  ('c0000000-0000-0000-0000-000000000001', 'super_admin', null, 'Sam Super', 'super@afyapulse.test'),
  ('c0000000-0000-0000-0000-000000000002', 'hospital_admin', 'b0000000-0000-0000-0000-000000000001', 'Alice Admin', 'admin1@afyapulse.test'),
  ('c0000000-0000-0000-0000-000000000003', 'hospital_admin', 'b0000000-0000-0000-0000-000000000002', 'Bosco Admin', 'admin2@afyapulse.test'),
  ('c0000000-0000-0000-0000-000000000004', 'healthcare_worker', 'b0000000-0000-0000-0000-000000000001', 'Grace Uwase', 'worker1a@afyapulse.test'),
  ('c0000000-0000-0000-0000-000000000005', 'healthcare_worker', 'b0000000-0000-0000-0000-000000000001', 'Jean Mugisha', 'worker1b@afyapulse.test'),
  ('c0000000-0000-0000-0000-000000000006', 'healthcare_worker', 'b0000000-0000-0000-0000-000000000002', 'Diane Ingabire', 'worker2@afyapulse.test');

insert into public.patients (id, hospital_id, full_name, phone, preferred_language, sex) values
  ('d0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000001', 'Emmanuel Habimana', '+250788100001', 'rw', 'male'),
  ('d0000000-0000-0000-0000-000000000002', 'b0000000-0000-0000-0000-000000000001', 'Claudine Mukamana', '+250788100002', 'rw', 'female'),
  ('d0000000-0000-0000-0000-000000000003', 'b0000000-0000-0000-0000-000000000001', 'Peter Okello', '+250788100003', 'en', 'male'),
  ('d0000000-0000-0000-0000-000000000004', 'b0000000-0000-0000-0000-000000000002', 'Josiane Uwimana', '+250788100004', 'rw', 'female');

insert into public.patient_conditions (patient_id, condition_code) values
  ('d0000000-0000-0000-0000-000000000001', 'hypertension'),
  ('d0000000-0000-0000-0000-000000000002', 'diabetes'),
  ('d0000000-0000-0000-0000-000000000003', 'hypertension'),
  ('d0000000-0000-0000-0000-000000000003', 'diabetes'),
  ('d0000000-0000-0000-0000-000000000004', 'hypertension');

insert into public.patient_assignments (patient_id, worker_id) values
  ('d0000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000004'),
  ('d0000000-0000-0000-0000-000000000002', 'c0000000-0000-0000-0000-000000000004'),
  ('d0000000-0000-0000-0000-000000000003', 'c0000000-0000-0000-0000-000000000005'),
  ('d0000000-0000-0000-0000-000000000004', 'c0000000-0000-0000-0000-000000000006');

-- Consent to automated calls (all demo patients) and to call recording (all but Peter).
insert into public.consents (subject, patient_id, consent_type, granted, method, recorded_by) values
  ('patient', 'd0000000-0000-0000-0000-000000000001', 'automated_calls', true, 'verbal_recorded', 'c0000000-0000-0000-0000-000000000004'),
  ('patient', 'd0000000-0000-0000-0000-000000000002', 'automated_calls', true, 'verbal_recorded', 'c0000000-0000-0000-0000-000000000004'),
  ('patient', 'd0000000-0000-0000-0000-000000000003', 'automated_calls', true, 'written', 'c0000000-0000-0000-0000-000000000005'),
  ('patient', 'd0000000-0000-0000-0000-000000000004', 'automated_calls', true, 'verbal_recorded', 'c0000000-0000-0000-0000-000000000006'),
  ('patient', 'd0000000-0000-0000-0000-000000000001', 'call_recording', true, 'verbal_recorded', 'c0000000-0000-0000-0000-000000000004'),
  ('patient', 'd0000000-0000-0000-0000-000000000002', 'call_recording', true, 'verbal_recorded', 'c0000000-0000-0000-0000-000000000004'),
  ('patient', 'd0000000-0000-0000-0000-000000000004', 'call_recording', true, 'verbal_recorded', 'c0000000-0000-0000-0000-000000000006');

-- Weekly call: Tuesdays 10:00 hospital time.
insert into public.call_schedules (patient_id, day_of_week, local_time) values
  ('d0000000-0000-0000-0000-000000000001', 2, '10:00'),
  ('d0000000-0000-0000-0000-000000000002', 2, '10:00'),
  ('d0000000-0000-0000-0000-000000000003', 2, '10:00'),
  ('d0000000-0000-0000-0000-000000000004', 2, '10:00');

-- Upcoming appointments (the call asks about these).
insert into public.appointments (patient_id, scheduled_at) values
  ('d0000000-0000-0000-0000-000000000001', now() + interval '10 days'),
  ('d0000000-0000-0000-0000-000000000002', now() + interval '6 days'),
  ('d0000000-0000-0000-0000-000000000003', now() + interval '14 days');

insert into public.medications (patient_id, name, dose, frequency) values
  ('d0000000-0000-0000-0000-000000000001', 'Amlodipine', '5 mg', 'once daily'),
  ('d0000000-0000-0000-0000-000000000002', 'Metformin', '500 mg', 'twice daily'),
  ('d0000000-0000-0000-0000-000000000003', 'Amlodipine', '10 mg', 'once daily'),
  ('d0000000-0000-0000-0000-000000000003', 'Metformin', '850 mg', 'twice daily'),
  ('d0000000-0000-0000-0000-000000000004', 'Hydrochlorothiazide', '25 mg', 'once daily');
