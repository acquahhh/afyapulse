import { RecordingUploadForm, QuestionTextForm } from "@/components/recording-forms";
import { requireRole } from "@/lib/auth/session";
import { QUESTION_LABEL, label } from "@/lib/labels";
import { recordingHints } from "@/lib/recordings/files";
import { createClient } from "@/lib/supabase/server";

/** Languages Africa's Talking can read aloud; others need a recording for every question. */
const TTS_LANGUAGES = new Set(["en"]);

interface Row {
  id: string;
  language_code: string;
  question_key: string;
  prompt_text: string;
  needs_review: boolean;
  audio_path: string | null;
  audio_updated_at: string | null;
  sort_order: number;
}

export default async function RecordingsPage() {
  await requireRole("super_admin");
  const supabase = await createClient();
  const [{ data: languages }, { data }] = await Promise.all([
    supabase.from("languages").select("code, name").eq("is_active", true).order("name"),
    supabase
      .from("question_templates")
      .select("id, language_code, question_key, prompt_text, needs_review, audio_path, audio_updated_at, sort_order")
      .is("condition_code", null)
      .eq("is_active", true)
      .order("sort_order"),
  ]);
  const rows = (data ?? []) as Row[];

  return (
    <div className="grid gap-8">
      <div>
        <h1 className="text-2xl font-semibold">Call questions and recordings</h1>
        <p className="text-muted-foreground mt-1 max-w-3xl text-sm">
          Each question is played to the patient during the weekly call. English can be read aloud by the phone system;
          other languages need a recording of every question before their patients can be called. Use a clear voice,
          a quiet room, and .mp3 or .wav files under 5 MB. Only use a person&apos;s voice with their written consent.
        </p>
      </div>
      {(languages ?? []).map((lang) => {
        const qs = rows.filter((r) => r.language_code === lang.code);
        const tts = TTS_LANGUAGES.has(lang.code);
        const recorded = qs.filter((q) => q.audio_path).length;
        const checked = qs.filter((q) => !q.needs_review).length;
        const ready = tts || recorded === qs.length;
        return (
          <section key={lang.code} className="grid gap-3" data-testid={`lang-${lang.code}`}>
            <div className="flex flex-wrap items-baseline gap-3">
              <h2 className="text-lg font-medium">{lang.name}</h2>
              <span className="text-sm" data-testid={`ready-${lang.code}`}>
                {tts ? "Read aloud automatically" : `${recorded} of ${qs.length} recorded`} · {checked} of {qs.length} checked ·{" "}
                <strong className={ready ? "text-emerald-700" : "text-destructive"}>
                  {ready ? "Ready for live calls" : "Not ready for live calls"}
                </strong>
              </span>
            </div>
            <div className="bg-background divide-y rounded-xl border">
              {qs.map((q) => {
                const title = label(QUESTION_LABEL, q.question_key);
                const name = `${lang.name}: ${title}`;
                const hints = recordingHints(q.prompt_text);
                return (
                  <div key={q.id} className="grid gap-3 p-4 md:grid-cols-[1fr_18rem]" data-testid={`q-${lang.code}-${q.question_key}`}>
                    <div className="grid gap-1">
                      <p className="text-sm font-medium">
                        {title}
                        {q.needs_review ? <span className="ml-2 text-xs font-normal text-amber-700">wording not checked yet</span> : null}
                      </p>
                      <QuestionTextForm id={q.id} text={q.prompt_text} checked={!q.needs_review} label={name} />
                      {hints.length && !tts ? (
                        <ul className="text-muted-foreground list-inside list-disc text-xs">
                          {hints.map((h) => <li key={h}>{h}</li>)}
                        </ul>
                      ) : null}
                    </div>
                    <div className="grid content-start gap-2">
                      {q.audio_path ? (
                        <audio
                          controls
                          preload="none"
                          src={`/api/audio/${q.language_code}/${q.question_key}?v=${q.audio_updated_at ? new Date(q.audio_updated_at).getTime() : 0}`}
                          className="w-full"
                          data-testid="recording-player"
                        />
                      ) : (
                        <p className="text-muted-foreground text-xs">{tts ? "No recording (read aloud instead)" : "No recording yet"}</p>
                      )}
                      <RecordingUploadForm id={q.id} label={name} hasRecording={Boolean(q.audio_path)} />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}
