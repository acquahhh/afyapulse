-- AfyaPulse core schema
-- 23 tables, constraints, indexes, updated_at triggers, seed data.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------
create type public.app_role as enum ('super_admin', 'hospital_admin', 'healthcare_worker');
create type public.patient_status as enum ('active', 'paused', 'discharged', 'deceased');
create type public.consent_type as enum ('automated_calls', 'data_processing', 'voice_cloning');
create type public.consent_subject as enum ('patient', 'staff');
create type public.voice_profile_status as enum ('draft', 'pending_review', 'approved', 'rejected', 'revoked');
create type public.call_status as enum ('scheduled', 'queued', 'ringing', 'in_progress', 'completed', 'no_answer', 'busy', 'failed', 'cancelled');
create type public.risk_priority as enum ('routine', 'follow_up', 'urgent', 'emergency');
create type public.alert_type as enum (
  'red_flag_symptom', 'urgent_phrase', 'high_blood_pressure', 'abnormal_glucose',
  'medication_nonadherence', 'side_effects', 'symptom_reported', 'callback_requested',
  'comprehension_issue'
);
create type public.alert_status as enum ('open', 'acknowledged', 'resolved', 'dismissed');
create type public.appointment_status as enum ('scheduled', 'attended', 'missed', 'cancelled', 'rescheduled');
create type public.notification_channel as enum ('email', 'sms', 'in_app');
create type public.notification_status as enum ('pending', 'sent', 'failed');

-- ---------------------------------------------------------------------------
-- updated_at trigger
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 1. organizations
-- ---------------------------------------------------------------------------
create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  country_code char(2) not null default 'RW',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 2. hospitals
-- ---------------------------------------------------------------------------
create table public.hospitals (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  name text not null check (length(trim(name)) > 0),
  district text,
  timezone text not null default 'Africa/Kigali',
  alert_email text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, name)
);
create index hospitals_organization_idx on public.hospitals(organization_id);

-- ---------------------------------------------------------------------------
-- 3. languages (stored in DB so more can be added without code changes)
-- ---------------------------------------------------------------------------
create table public.languages (
  code text primary key check (code ~ '^[a-z]{2,3}(-[A-Z]{2})?$'),
  name text not null,
  native_name text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 4. conditions
-- ---------------------------------------------------------------------------
create table public.conditions (
  code text primary key check (code ~ '^[a-z_]+$'),
  name text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 5. profiles (staff users; patients do not log in in the MVP)
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role public.app_role not null,
  hospital_id uuid references public.hospitals(id) on delete restrict,
  full_name text not null,
  email text,
  phone text check (phone is null or phone ~ '^\+[1-9][0-9]{7,14}$'),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- super admins are global; everyone else belongs to exactly one hospital
  constraint profiles_hospital_matches_role check (
    (role = 'super_admin' and hospital_id is null)
    or (role <> 'super_admin' and hospital_id is not null)
  )
);
create index profiles_hospital_idx on public.profiles(hospital_id);

-- ---------------------------------------------------------------------------
-- 6. patients
-- ---------------------------------------------------------------------------
create table public.patients (
  id uuid primary key default gen_random_uuid(),
  hospital_id uuid not null references public.hospitals(id) on delete restrict,
  medical_record_number text,
  full_name text not null check (length(trim(full_name)) > 0),
  phone text not null check (phone ~ '^\+[1-9][0-9]{7,14}$'),
  preferred_language text not null references public.languages(code),
  date_of_birth date check (date_of_birth is null or date_of_birth <= current_date),
  sex text check (sex is null or sex in ('female', 'male', 'other')),
  status public.patient_status not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (hospital_id, medical_record_number)
);
create index patients_hospital_idx on public.patients(hospital_id);
create index patients_phone_idx on public.patients(phone);

-- ---------------------------------------------------------------------------
-- 7. patient_conditions
-- ---------------------------------------------------------------------------
create table public.patient_conditions (
  patient_id uuid not null references public.patients(id) on delete cascade,
  condition_code text not null references public.conditions(code),
  diagnosed_on date,
  created_at timestamptz not null default now(),
  primary key (patient_id, condition_code)
);

-- ---------------------------------------------------------------------------
-- 8. patient_assignments (worker <-> patient)
-- ---------------------------------------------------------------------------
create table public.patient_assignments (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients(id) on delete cascade,
  worker_id uuid not null references public.profiles(id) on delete cascade,
  is_active boolean not null default true,
  assigned_at timestamptz not null default now(),
  ended_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ended_at is null or ended_at >= assigned_at)
);
create unique index patient_assignments_one_active
  on public.patient_assignments(patient_id, worker_id) where is_active;
create index patient_assignments_worker_idx on public.patient_assignments(worker_id) where is_active;

-- A patient can only be assigned to an active healthcare worker of the same hospital.
create or replace function public.check_patient_assignment()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (
    select 1
    from public.profiles w
    join public.patients p on p.hospital_id = w.hospital_id
    where w.id = new.worker_id and p.id = new.patient_id
      and w.role = 'healthcare_worker' and w.is_active
  ) then
    raise exception 'worker % must be an active healthcare worker in the patient''s hospital', new.worker_id
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger patient_assignments_check
  before insert or update of patient_id, worker_id on public.patient_assignments
  for each row execute function public.check_patient_assignment();

-- ---------------------------------------------------------------------------
-- 9. medications (recorded by clinicians; the AI never changes these)
-- ---------------------------------------------------------------------------
create table public.medications (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients(id) on delete cascade,
  name text not null,
  dose text,
  frequency text,
  prescribed_by uuid references public.profiles(id) on delete set null,
  is_active boolean not null default true,
  started_on date,
  stopped_on date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (stopped_on is null or started_on is null or stopped_on >= started_on)
);
create index medications_patient_idx on public.medications(patient_id);

-- ---------------------------------------------------------------------------
-- 10. appointments
-- ---------------------------------------------------------------------------
create table public.appointments (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients(id) on delete cascade,
  scheduled_at timestamptz not null,
  status public.appointment_status not null default 'scheduled',
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index appointments_patient_idx on public.appointments(patient_id, scheduled_at);

-- ---------------------------------------------------------------------------
-- 11. consents
-- ---------------------------------------------------------------------------
create table public.consents (
  id uuid primary key default gen_random_uuid(),
  subject public.consent_subject not null,
  patient_id uuid references public.patients(id) on delete cascade,
  profile_id uuid references public.profiles(id) on delete cascade,
  consent_type public.consent_type not null,
  granted boolean not null,
  method text not null check (method in ('verbal_recorded', 'written', 'digital')),
  evidence_url text,
  recorded_by uuid references public.profiles(id) on delete set null,
  granted_at timestamptz not null default now(),
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint consents_subject_matches check (
    (subject = 'patient' and patient_id is not null and profile_id is null)
    or (subject = 'staff' and profile_id is not null and patient_id is null)
  ),
  check (revoked_at is null or revoked_at >= granted_at)
);
create index consents_patient_idx on public.consents(patient_id);
create index consents_profile_idx on public.consents(profile_id);

-- ---------------------------------------------------------------------------
-- 12. voice_profiles (an approved profile REQUIRES a consent record)
-- ---------------------------------------------------------------------------
create table public.voice_profiles (
  id uuid primary key default gen_random_uuid(),
  hospital_id uuid not null references public.hospitals(id) on delete cascade,
  owner_profile_id uuid not null references public.profiles(id) on delete cascade,
  language_code text not null references public.languages(code),
  provider_voice_id text,
  status public.voice_profile_status not null default 'draft',
  consent_id uuid references public.consents(id) on delete restrict,
  approved_by uuid references public.profiles(id) on delete set null,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint voice_profiles_approved_needs_consent check (
    status <> 'approved' or (consent_id is not null and approved_at is not null)
  )
);

-- The consent must be a granted, unrevoked voice_cloning consent from the voice owner.
create or replace function public.check_voice_profile_consent()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'approved' then
    if not exists (
      select 1 from public.consents c
      where c.id = new.consent_id
        and c.subject = 'staff'
        and c.profile_id = new.owner_profile_id
        and c.consent_type = 'voice_cloning'
        and c.granted
        and c.revoked_at is null
    ) then
      raise exception 'voice profile % cannot be approved without a valid voice_cloning consent from its owner', new.id
        using errcode = 'check_violation';
    end if;
  end if;
  return new;
end;
$$;

create trigger voice_profiles_consent_check
  before insert or update on public.voice_profiles
  for each row execute function public.check_voice_profile_consent();

-- ---------------------------------------------------------------------------
-- 13. question_templates
-- ---------------------------------------------------------------------------
create table public.question_templates (
  id uuid primary key default gen_random_uuid(),
  condition_code text references public.conditions(code),  -- null = asked for every condition
  language_code text not null references public.languages(code),
  question_key text not null check (question_key ~ '^[a-z_]+$'),
  prompt_text text not null,
  sort_order int not null default 0,
  is_active boolean not null default true,
  version int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index question_templates_unique
  on public.question_templates(coalesce(condition_code, ''), language_code, question_key, version);

-- ---------------------------------------------------------------------------
-- 14. call_schedules
-- ---------------------------------------------------------------------------
create table public.call_schedules (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients(id) on delete cascade,
  day_of_week smallint not null check (day_of_week between 0 and 6),  -- 0 = Sunday
  local_time time not null,
  max_attempts smallint not null default 3 check (max_attempts between 1 and 10),
  retry_interval_minutes int not null default 60 check (retry_interval_minutes > 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index call_schedules_one_active on public.call_schedules(patient_id) where is_active;

-- ---------------------------------------------------------------------------
-- 15. calls
-- ---------------------------------------------------------------------------
create table public.calls (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients(id) on delete cascade,
  schedule_id uuid references public.call_schedules(id) on delete set null,
  cycle_key text not null check (cycle_key ~ '^[0-9]{4}-W[0-9]{2}$'),  -- ISO week, e.g. 2026-W49
  attempt_number smallint not null default 1 check (attempt_number between 1 and 10),
  status public.call_status not null default 'scheduled',
  language_code text not null references public.languages(code),
  provider text not null default 'mock',
  provider_call_id text,
  scheduled_for timestamptz not null,
  started_at timestamptz,
  ended_at timestamptz,
  duration_seconds int check (duration_seconds is null or duration_seconds >= 0),
  failure_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ended_at is null or started_at is null or ended_at >= started_at),
  -- blocks duplicate weekly calls
  constraint calls_cycle_attempt_unique unique (patient_id, cycle_key, attempt_number),
  constraint calls_id_patient_unique unique (id, patient_id)
);
-- only one active call per patient
create unique index calls_one_active_per_patient
  on public.calls(patient_id) where status in ('queued', 'ringing', 'in_progress');
create unique index calls_provider_call_id_unique
  on public.calls(provider, provider_call_id) where provider_call_id is not null;
create index calls_patient_idx on public.calls(patient_id, scheduled_for desc);
create index calls_due_idx on public.calls(scheduled_for) where status = 'scheduled';

-- ---------------------------------------------------------------------------
-- 16. call_responses
-- ---------------------------------------------------------------------------
create table public.call_responses (
  id uuid primary key default gen_random_uuid(),
  call_id uuid not null references public.calls(id) on delete cascade,
  question_template_id uuid references public.question_templates(id) on delete set null,
  question_key text not null,
  answer_text text,
  created_at timestamptz not null default now(),
  unique (call_id, question_key)
);

-- ---------------------------------------------------------------------------
-- 17. call_transcripts
-- ---------------------------------------------------------------------------
create table public.call_transcripts (
  id uuid primary key default gen_random_uuid(),
  call_id uuid not null unique references public.calls(id) on delete cascade,
  language_code text not null references public.languages(code),
  transcript text not null,
  confidence numeric(4,3) check (confidence is null or confidence between 0 and 1),
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 18. risk_assessments (output of the deterministic engine)
-- ---------------------------------------------------------------------------
create table public.risk_assessments (
  id uuid primary key default gen_random_uuid(),
  call_id uuid not null unique references public.calls(id) on delete cascade,
  extraction jsonb not null,          -- validated LLM facts
  priority public.risk_priority not null,  -- set by the engine, never by the LLM
  escalate_to_human boolean not null,
  reasons jsonb not null default '[]'::jsonb check (jsonb_typeof(reasons) = 'array'),
  engine_version text not null,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 19. alerts
-- ---------------------------------------------------------------------------
create table public.alerts (
  id uuid primary key default gen_random_uuid(),
  call_id uuid not null,
  patient_id uuid not null references public.patients(id) on delete cascade,
  alert_type public.alert_type not null,
  priority public.risk_priority not null,
  status public.alert_status not null default 'open',
  assigned_to uuid references public.profiles(id) on delete set null,
  acknowledged_by uuid references public.profiles(id) on delete set null,
  acknowledged_at timestamptz,
  resolved_by uuid references public.profiles(id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- an alert's patient must be the call's patient
  constraint alerts_call_patient_fk foreign key (call_id, patient_id)
    references public.calls(id, patient_id) on delete cascade,
  -- stops duplicate alerts
  constraint alerts_call_type_unique unique (call_id, alert_type)
);
create index alerts_patient_idx on public.alerts(patient_id);
create index alerts_open_idx on public.alerts(priority, created_at) where status = 'open';

-- ---------------------------------------------------------------------------
-- 20. alert_notes
-- ---------------------------------------------------------------------------
create table public.alert_notes (
  id uuid primary key default gen_random_uuid(),
  alert_id uuid not null references public.alerts(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete restrict,
  body text not null check (length(trim(body)) > 0),
  created_at timestamptz not null default now()
);
create index alert_notes_alert_idx on public.alert_notes(alert_id);

-- ---------------------------------------------------------------------------
-- 21. webhook_events (unique event ids make repeated webhooks harmless)
-- ---------------------------------------------------------------------------
create table public.webhook_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null,
  event_id text not null,
  call_id uuid references public.calls(id) on delete set null,
  payload jsonb not null,
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  constraint webhook_events_unique unique (provider, event_id)
);

-- ---------------------------------------------------------------------------
-- 22. notifications
-- ---------------------------------------------------------------------------
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  alert_id uuid references public.alerts(id) on delete cascade,
  channel public.notification_channel not null,
  subject text,
  body text not null,
  status public.notification_status not null default 'pending',
  provider_message_id text,
  error text,
  sent_at timestamptz,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (alert_id, recipient_id, channel)
);
create index notifications_recipient_idx on public.notifications(recipient_id, created_at desc);

-- ---------------------------------------------------------------------------
-- 23. audit_logs
-- ---------------------------------------------------------------------------
create table public.audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid references public.profiles(id) on delete set null,
  hospital_id uuid references public.hospitals(id) on delete set null,
  action text not null,
  table_name text,
  record_id text,
  old_data jsonb,
  new_data jsonb,
  created_at timestamptz not null default now()
);
create index audit_logs_hospital_idx on public.audit_logs(hospital_id, created_at desc);

-- ---------------------------------------------------------------------------
-- updated_at triggers on every table that has the column
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  for t in
    select c.table_name from information_schema.columns c
    where c.table_schema = 'public' and c.column_name = 'updated_at'
  loop
    execute format(
      'create trigger %I before update on public.%I for each row execute function public.set_updated_at()',
      t || '_set_updated_at', t);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Seeds
-- ---------------------------------------------------------------------------
insert into public.languages (code, name, native_name) values
  ('en', 'English', 'English'),
  ('rw', 'Kinyarwanda', 'Ikinyarwanda');

insert into public.conditions (code, name) values
  ('hypertension', 'Hypertension'),
  ('diabetes', 'Diabetes');
