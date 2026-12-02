-- Slice 6: staff management.
-- Profiles are inserted/updated by the signed-in admin (RLS decides what is allowed);
-- the login account itself is created server-side with the service role.

-- ---------------------------------------------------------------------------
-- Audit every change to staff profiles
-- ---------------------------------------------------------------------------
create or replace function public.audit_profile_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.audit_logs (actor_id, hospital_id, action, table_name, record_id, old_data, new_data)
  values (
    auth.uid(),
    coalesce(new.hospital_id, old.hospital_id),
    case
      when tg_op = 'INSERT' then 'staff.create'
      when old.is_active and not new.is_active then 'staff.deactivate'
      when not old.is_active and new.is_active then 'staff.reactivate'
      else 'staff.update'
    end,
    'profiles',
    new.id::text,
    case when tg_op = 'UPDATE' then jsonb_build_object('role', old.role, 'hospital_id', old.hospital_id, 'is_active', old.is_active, 'full_name', old.full_name) end,
    jsonb_build_object('role', new.role, 'hospital_id', new.hospital_id, 'is_active', new.is_active, 'full_name', new.full_name)
  );
  return new;
end;
$$;

create trigger profiles_audit
  after insert or update on public.profiles
  for each row execute function public.audit_profile_change();

-- ---------------------------------------------------------------------------
-- A worker with patients can't be deactivated (their patients would get no alerts),
-- and nobody can deactivate themselves (avoids locking a hospital out).
-- ---------------------------------------------------------------------------
create or replace function public.check_profile_deactivation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  if old.is_active and not new.is_active then
    if new.id = auth.uid() then
      raise exception 'you cannot deactivate your own account' using errcode = 'check_violation';
    end if;
    select count(*) into v_count from public.patient_assignments where worker_id = new.id and is_active;
    if v_count > 0 then
      raise exception 'reassign this worker''s % patient(s) before deactivating them', v_count
        using errcode = 'check_violation', hint = v_count::text;
    end if;
  end if;
  return new;
end;
$$;

create trigger profiles_check_deactivation
  before update of is_active on public.profiles
  for each row execute function public.check_profile_deactivation();

-- Only a super admin (or the server) may change an email address on a profile.
create or replace function public.protect_profile_privileges()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if auth.uid() is not null and not public.is_super_admin() then
    if (new.role, new.hospital_id) is distinct from (old.role, old.hospital_id) then
      raise exception 'only a super admin can change a role or hospital'
        using errcode = 'insufficient_privilege';
    end if;
    if new.email is distinct from old.email then
      raise exception 'email addresses are changed by a super admin'
        using errcode = 'insufficient_privilege';
    end if;
    -- People may edit their own name/phone, but not activate or deactivate themselves.
    if new.id = auth.uid() and new.is_active is distinct from old.is_active then
      raise exception 'you cannot change your own active status' using errcode = 'insufficient_privilege';
    end if;
  end if;
  return new;
end;
$$;

-- Staff counts per worker for the staff page (RLS-respecting view).
create or replace view public.staff_overview
with (security_invoker = true)
as
select p.id, p.full_name, p.email, p.phone, p.role, p.hospital_id, p.is_active, p.created_at,
       (select count(*) from public.patient_assignments a where a.worker_id = p.id and a.is_active)::int as active_patients
from public.profiles p;

grant select on public.staff_overview to authenticated;
