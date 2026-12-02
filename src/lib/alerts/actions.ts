"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

const triageSchema = z.object({
  callId: z.uuid(),
  action: z.enum(["acknowledge", "resolve", "dismiss"]),
  note: z.string().trim().max(2000, "Keep the note under 2000 characters").optional(),
});

export interface TriageState {
  error: string | null;
  done: string | null;
}

const DONE: Record<string, string> = {
  acknowledge: "Marked as being handled.",
  resolve: "Resolved.",
  dismiss: "Closed as not needed.",
};

/** Acknowledge / resolve / dismiss all open alerts of one call. Access is checked in the database. */
export async function triageCall(_prev: TriageState, formData: FormData): Promise<TriageState> {
  const parsed = triageSchema.safeParse({
    callId: formData.get("callId"),
    action: formData.get("action"),
    note: formData.get("note") ?? undefined,
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid request", done: null };

  const { callId, action, note } = parsed.data;
  if (action !== "acknowledge" && !note) {
    return { error: "Please write a short note saying what was done.", done: null };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("triage_call_alerts", { p_call_id: callId, p_action: action, p_note: note || null });
  if (error) {
    if (error.code === "42501") return { error: "You don't have access to this patient.", done: null };
    if (error.code === "23514") return { error: "These alerts have already been handled. Refresh the page.", done: null };
    return { error: "Something went wrong. Please try again.", done: null };
  }

  revalidatePath("/worker", "layout");
  revalidatePath("/hospital", "layout");
  return { error: null, done: DONE[action] ?? "Saved." };
}
