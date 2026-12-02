-- AfyaPulse row level security
--
-- super_admin       : everything
-- hospital_admin    : only their own hospital
-- healthcare_worker : only patients actively assigned to them
-- anon              : nothing
-- service_role bypasses RLS (server-side jobs: call engine, webhooks, alerts).

-- ---------------------------------------------------------------------------
-- Helper functions (security definer so they can read profiles under RLS)
-- ---------------------------------------------------------------------------
create or replace function public.current_app_role()
returns public.app_role
language sql stable security definer
set search_path = ''
as $$
  select p.role from public.profiles p where p.id = auth.uid() and p.is_active;
$$;

create or replace function public.current_hospital_id()
returns uuid
language sql stable security definer
set search_path = ''
as $$
  select p.hospital_id from public.profiles p where p.id = auth.uid() and p.is_active;
$$;

create or replace function public.is_super_admin()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select coalesce(public.current_app_role() = 'super_admin', false);
$$;

create or replace function public.is_hospital_admin_of(p_hospital_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select coalesce(
    public.current_app_role() = 'hospital_admin' and public.current_hospital_id() = p_hospital_id,
    false);
$$;

create or replace function public.can_access_hospital(p_hospital_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.is_super_admin()
      or coalesce(public.current_hospital_id() = p_hospital_id, false);
$$;

-- Read access to a patient and everything hanging off it.
create or replace function public.can_access_patient(p_patient_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select case public.current_app_role()
    when 'super_admin' then true
    when 'hospital_admin' then exists (
      select 1 from public.patients p
      where p.id = p_patient_id and p.hospital_id = public.current_hospital_id())
    when 'healthcare_worker' then exists (
      select 1
      from public.patient_assignments a
      join public.patients p on p.id = a.patient_id
      where a.patient_id = p_patient_id
        and a.worker_id = auth.uid()
        and a.is_active
        and p.hospital_id = public.current_hospital_id())
    else false
  end;
$$;

-- Administrative access to a patient (enrolment, assignments, schedules).
create or replace function public.can_manage_patient(p_patient_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.is_super_admin() or exists (
    select 1 from public.patients p
    where p.id = p_patient_id and public.is_hospital_admin_of(p.hospital_id));
$$;

revoke all on function public.current_app_role() from public, anon;
revoke all on function public.current_hospital_id() from public, anon;
revoke all on function public.is_super_admin() from public, anon;
revoke all on function public.is_hospital_admin_of(uuid) from public, anon;
revoke all on function public.can_access_hospital(uuid) from public, anon;
revoke all on function public.can_access_patient(uuid) from public, anon;
revoke all on function public.can_manage_patient(uuid) from public, anon;
grant execute on function public.current_app_role() to authenticated, service_role;
grant execute on function public.current_hospital_id() to authenticated, service_role;
grant execute on function public.is_super_admin() to authenticated, service_role;
grant execute on function public.is_hospital_admin_of(uuid) to authenticated, service_role;
grant execute on function public.can_access_hospital(uuid) to authenticated, service_role;
grant execute on function public.can_access_patient(uuid) to authenticated, service_role;
grant execute on function public.can_manage_patient(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Enable RLS on every table in public, and give anon nothing
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Reference data: readable by staff, writable by super admin
-- ---------------------------------------------------------------------------
create policy languages_read on public.languages for select to authenticated using (true);
create policy languages_write on public.languages for all to authenticated
  using (public.is_super_admin()) with check (public.is_super_admin());

create policy conditions_read on public.conditions for select to authenticated using (true);
create policy conditions_write on public.conditions for all to authenticated
  using (public.is_super_admin()) with check (public.is_super_admin());

create policy question_templates_read on public.question_templates for select to authenticated using (true);
create policy question_templates_write on public.question_templates for all to authenticated
  using (public.is_super_admin()) with check (public.is_super_admin());

-- ---------------------------------------------------------------------------
-- Organizations & hospitals
-- ---------------------------------------------------------------------------
create policy organizations_read on public.organizations for select to authenticated
  using (public.is_super_admin() or exists (
    select 1 from public.hospitals h
    where h.organization_id = organizations.id and h.id = public.current_hospital_id()));
create policy organizations_write on public.organizations for all to authenticated
  using (public.is_super_admin()) with check (public.is_super_admin());

create policy hospitals_read on public.hospitals for select to authenticated
  using (public.can_access_hospital(id));
create policy hospitals_super_write on public.hospitals for all to authenticated
  using (public.is_super_admin()) with check (public.is_super_admin());
create policy hospitals_admin_update on public.hospitals for update to authenticated
  using (public.is_hospital_admin_of(id)) with check (public.is_hospital_admin_of(id));

-- ---------------------------------------------------------------------------
-- Profiles
-- ---------------------------------------------------------------------------
create policy profiles_read on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_super_admin() or public.can_access_hospital(hospital_id));
create policy profiles_super_write on public.profiles for all to authenticated
  using (public.is_super_admin()) with check (public.is_super_admin());
create policy profiles_admin_write on public.profiles for all to authenticated
  using (public.is_hospital_admin_of(hospital_id))
  with check (public.is_hospital_admin_of(hospital_id) and role <> 'super_admin');
create policy profiles_self_update on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- Only a super admin (or the server) may change someone's role or hospital.
create or replace function public.protect_profile_privileges()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (new.role, new.hospital_id) is distinct from (old.role, old.hospital_id)
     and auth.uid() is not null
     and not public.is_super_admin() then
    raise exception 'only a super admin can change a role or hospital'
      using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$$;

create trigger profiles_protect_privileges
  before update on public.profiles
  for each row execute function public.protect_profile_privileges();

-- ---------------------------------------------------------------------------
-- Patients and patient-owned records
-- ---------------------------------------------------------------------------
create policy patients_read on public.patients for select to authenticated
  using (public.can_access_patient(id));
create policy patients_write on public.patients for all to authenticated
  using (public.is_super_admin() or public.is_hospital_admin_of(hospital_id))
  with check (public.is_super_admin() or public.is_hospital_admin_of(hospital_id));

create policy patient_assignments_read on public.patient_assignments for select to authenticated
  using (worker_id = auth.uid() or public.can_manage_patient(patient_id));
create policy patient_assignments_write on public.patient_assignments for all to authenticated
  using (public.can_manage_patient(patient_id)) with check (public.can_manage_patient(patient_id));

create policy call_schedules_read on public.call_schedules for select to authenticated
  using (public.can_access_patient(patient_id));
create policy call_schedules_write on public.call_schedules for all to authenticated
  using (public.can_manage_patient(patient_id)) with check (public.can_manage_patient(patient_id));

-- Clinical records: anyone with access to the patient may read and record.
create policy patient_conditions_all on public.patient_conditions for all to authenticated
  using (public.can_access_patient(patient_id)) with check (public.can_access_patient(patient_id));
create policy medications_all on public.medications for all to authenticated
  using (public.can_access_patient(patient_id)) with check (public.can_access_patient(patient_id));
create policy appointments_all on public.appointments for all to authenticated
  using (public.can_access_patient(patient_id)) with check (public.can_access_patient(patient_id));

-- ---------------------------------------------------------------------------
-- Consents & voice profiles
-- ---------------------------------------------------------------------------
create policy consents_all on public.consents for all to authenticated
  using (
    (subject = 'patient' and public.can_access_patient(patient_id))
    or (subject = 'staff' and (
      profile_id = auth.uid() or public.is_super_admin() or exists (
        select 1 from public.profiles pr
        where pr.id = consents.profile_id and public.is_hospital_admin_of(pr.hospital_id)))))
  with check (
    (subject = 'patient' and public.can_access_patient(patient_id))
    or (subject = 'staff' and (
      profile_id = auth.uid() or public.is_super_admin() or exists (
        select 1 from public.profiles pr
        where pr.id = consents.profile_id and public.is_hospital_admin_of(pr.hospital_id)))));

create policy voice_profiles_read on public.voice_profiles for select to authenticated
  using (public.can_access_hospital(hospital_id));
create policy voice_profiles_write on public.voice_profiles for all to authenticated
  using (public.is_super_admin() or public.is_hospital_admin_of(hospital_id))
  with check (public.is_super_admin() or public.is_hospital_admin_of(hospital_id));

-- ---------------------------------------------------------------------------
-- Calls and AI output: read-only for staff; written by the server only
-- ---------------------------------------------------------------------------
create policy calls_read on public.calls for select to authenticated
  using (public.can_access_patient(patient_id));

create policy call_responses_read on public.call_responses for select to authenticated
  using (exists (select 1 from public.calls c where c.id = call_id and public.can_access_patient(c.patient_id)));

create policy call_transcripts_read on public.call_transcripts for select to authenticated
  using (exists (select 1 from public.calls c where c.id = call_id and public.can_access_patient(c.patient_id)));

create policy risk_assessments_read on public.risk_assessments for select to authenticated
  using (exists (select 1 from public.calls c where c.id = call_id and public.can_access_patient(c.patient_id)));

-- ---------------------------------------------------------------------------
-- Alerts: staff can read and work them, but cannot change type or priority
-- ---------------------------------------------------------------------------
create policy alerts_read on public.alerts for select to authenticated
  using (public.can_access_patient(patient_id));
create policy alerts_update on public.alerts for update to authenticated
  using (public.can_access_patient(patient_id)) with check (public.can_access_patient(patient_id));

revoke insert, update, delete on public.alerts from authenticated;
grant update (status, assigned_to, acknowledged_by, acknowledged_at, resolved_by, resolved_at)
  on public.alerts to authenticated;

create policy alert_notes_read on public.alert_notes for select to authenticated
  using (exists (select 1 from public.alerts a where a.id = alert_id and public.can_access_patient(a.patient_id)));
create policy alert_notes_insert on public.alert_notes for insert to authenticated
  with check (author_id = auth.uid() and exists (
    select 1 from public.alerts a where a.id = alert_id and public.can_access_patient(a.patient_id)));

-- ---------------------------------------------------------------------------
-- Server-only tables
-- ---------------------------------------------------------------------------
create policy webhook_events_read on public.webhook_events for select to authenticated
  using (public.is_super_admin());

create policy notifications_read on public.notifications for select to authenticated
  using (recipient_id = auth.uid() or public.is_super_admin());
create policy notifications_mark_read on public.notifications for update to authenticated
  using (recipient_id = auth.uid()) with check (recipient_id = auth.uid());
revoke insert, update, delete on public.notifications from authenticated;
grant update (read_at) on public.notifications to authenticated;

create policy audit_logs_read on public.audit_logs for select to authenticated
  using (public.is_super_admin() or public.is_hospital_admin_of(hospital_id));
revoke insert, update, delete on public.audit_logs from authenticated;

-- Staff never write call data directly.
revoke insert, update, delete on public.calls, public.call_responses, public.call_transcripts,
  public.risk_assessments, public.webhook_events from authenticated;
