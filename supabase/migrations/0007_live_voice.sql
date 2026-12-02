-- Slice 7: live calls through Africa's Talking (webhook driven).

-- Where a live call is in its script between webhook requests.
alter table public.calls add column script_state jsonb;

-- Pre-recorded audio for a prompt (required for Kinyarwanda; English can use text-to-speech).
alter table public.question_templates
  add column audio_url text check (audio_url is null or audio_url ~ '^https://');

-- Keypad question asked when the patient did NOT agree to recording
-- (the spoken "how are you feeling" answer is a voice recording, so it needs consent).
insert into public.question_templates (condition_code, language_code, question_key, sort_order, answer_type, options, needs_review, prompt_text) values
(null, 'en', 'new_problem', 65, 'dtmf', '{"1":"yes","2":"no"}', false,
 'Do you have any new health problem, or do you feel unwell this week? Press 1 for yes. Press 2 for no.'),
(null, 'rw', 'new_problem', 65, 'dtmf', '{"1":"yes","2":"no"}', true,
 'Hari ikibazo gishya cy''ubuzima ufite, cyangwa wumvise utameze neza muri iki cyumweru? Kanda 1 kuri yego. Kanda 2 kuri oya.');
