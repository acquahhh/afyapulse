-- Slice 8: recorded prompts.
-- Files live in a PRIVATE storage bucket; the app serves them to Africa's Talking at
-- /api/audio/<language>/<question_key>. Only super admins can upload or change prompts.

alter table public.question_templates
  add column audio_path text check (audio_path is null or audio_path ~ '^[a-z]{2,3}/[a-z_]+/[A-Za-z0-9._-]+\.(mp3|wav)$'),
  add column audio_updated_at timestamptz;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('prompt-audio', 'prompt-audio', false, 5242880,
        array['audio/mpeg', 'audio/mp3', 'audio/wav', 'audio/x-wav', 'audio/wave'])
on conflict (id) do nothing;

create policy prompt_audio_super_admin_read on storage.objects for select to authenticated
  using (bucket_id = 'prompt-audio' and public.is_super_admin());
create policy prompt_audio_super_admin_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'prompt-audio' and public.is_super_admin());
create policy prompt_audio_super_admin_update on storage.objects for update to authenticated
  using (bucket_id = 'prompt-audio' and public.is_super_admin())
  with check (bucket_id = 'prompt-audio' and public.is_super_admin());
create policy prompt_audio_super_admin_delete on storage.objects for delete to authenticated
  using (bucket_id = 'prompt-audio' and public.is_super_admin());

-- Audit every change to the call script (wording, review status, recordings).
create or replace function public.audit_question_template_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (old.prompt_text, old.needs_review, old.audio_path, old.is_active)
     is distinct from (new.prompt_text, new.needs_review, new.audio_path, new.is_active) then
    insert into public.audit_logs (actor_id, action, table_name, record_id, old_data, new_data)
    values (auth.uid(), 'question.update', 'question_templates', new.id::text,
            jsonb_build_object('prompt_text', old.prompt_text, 'needs_review', old.needs_review, 'audio_path', old.audio_path),
            jsonb_build_object('prompt_text', new.prompt_text, 'needs_review', new.needs_review, 'audio_path', new.audio_path));
  end if;
  return new;
end;
$$;

create trigger question_templates_audit
  after update on public.question_templates
  for each row execute function public.audit_question_template_change();
