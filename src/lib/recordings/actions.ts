"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { MAX_RECORDING_BYTES, recordingExtension, recordingPath } from "./files";

export interface RecState {
  error: string | null;
  done: string | null;
}

const BUCKET = "prompt-audio";
const idSchema = z.guid();

async function loadTemplate(id: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("question_templates")
    .select("id, language_code, question_key, audio_path")
    .eq("id", id)
    .maybeSingle();
  return { supabase, template: data as { id: string; language_code: string; question_key: string; audio_path: string | null } | null };
}

/** Save the wording of a question and whether a native speaker has checked it. Super admin only (RLS). */
export async function saveQuestion(_prev: RecState, fd: FormData): Promise<RecState> {
  const parsed = z
    .object({ id: idSchema, prompt_text: z.string().trim().min(5, "The question is too short").max(1000) })
    .safeParse({ id: fd.get("id"), prompt_text: fd.get("prompt_text") });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input", done: null };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("question_templates")
    .update({ prompt_text: parsed.data.prompt_text, needs_review: fd.get("checked") !== "on" })
    .eq("id", parsed.data.id)
    .select("id");
  if (error || !data?.length) return { error: "Only super admins can change the questions.", done: null };
  revalidatePath("/admin/recordings");
  return { error: null, done: "Saved." };
}

/** Upload (or replace) the recording for one question. */
export async function uploadRecording(_prev: RecState, fd: FormData): Promise<RecState> {
  const id = idSchema.safeParse(fd.get("id"));
  const file = fd.get("file");
  if (!id.success || !(file instanceof File) || file.size === 0) return { error: "Choose an audio file first.", done: null };
  const ext = recordingExtension(file.name);
  if (!ext) return { error: "Use an .mp3 or .wav file.", done: null };
  if (file.size > MAX_RECORDING_BYTES) return { error: "The file is bigger than 5 MB.", done: null };

  const { supabase, template } = await loadTemplate(id.data);
  if (!template) return { error: "Question not found.", done: null };

  const path = recordingPath(template.language_code, template.question_key, ext);
  const upload = await supabase.storage.from(BUCKET).upload(path, file, {
    contentType: ext === "mp3" ? "audio/mpeg" : "audio/wav",
    upsert: false,
  });
  if (upload.error) return { error: "Upload refused. Only super admins can upload recordings.", done: null };

  const { error } = await supabase
    .from("question_templates")
    .update({ audio_path: path, audio_updated_at: new Date().toISOString() })
    .eq("id", template.id);
  if (error) {
    await supabase.storage.from(BUCKET).remove([path]);
    return { error: "Could not save the recording.", done: null };
  }
  if (template.audio_path) await supabase.storage.from(BUCKET).remove([template.audio_path]);

  revalidatePath("/admin/recordings");
  return { error: null, done: "Recording saved." };
}

export async function removeRecording(_prev: RecState, fd: FormData): Promise<RecState> {
  const id = idSchema.safeParse(fd.get("id"));
  if (!id.success) return { error: "Invalid request", done: null };
  const { supabase, template } = await loadTemplate(id.data);
  if (!template?.audio_path) return { error: "There is no recording to remove.", done: null };

  const { error } = await supabase
    .from("question_templates")
    .update({ audio_path: null, audio_updated_at: new Date().toISOString() })
    .eq("id", template.id);
  if (error) return { error: "Only super admins can remove recordings.", done: null };
  await supabase.storage.from(BUCKET).remove([template.audio_path]);
  revalidatePath("/admin/recordings");
  return { error: null, done: "Recording removed." };
}
