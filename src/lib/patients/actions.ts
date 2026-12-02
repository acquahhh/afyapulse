"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { enrolmentFromForm, enrolmentSchema } from "./enrolment";

export interface EnrolState {
  error: string | null;
  fieldErrors: Record<string, string>;
  /** Echo of what was typed, so a failed submit doesn't wipe the form. */
  values: Record<string, string | string[] | boolean>;
  attempt: number;
}

export async function enrolPatient(prev: EnrolState, formData: FormData): Promise<EnrolState> {
  const raw = enrolmentFromForm(formData) as Record<string, string | string[] | boolean>;
  const fail = (error: string | null, fieldErrors: Record<string, string> = {}): EnrolState => ({
    error, fieldErrors, values: raw, attempt: prev.attempt + 1,
  });

  const parsed = enrolmentSchema.safeParse(raw);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "form");
      fieldErrors[key] ??= issue.message;
    }
    return fail("Please fix the highlighted fields.", fieldErrors);
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("enroll_patient", {
    p: { ...parsed.data, sex: parsed.data.sex || null },
  });

  if (error || !data) {
    if (error?.code === "42501") return fail("Only hospital admins can enrol patients.");
    if (error?.message.includes("healthcare worker")) return fail(null, { worker_id: "Choose an active worker from your hospital" });
    if (error?.code === "23505") return fail(null, { medical_record_number: "This record number is already used in your hospital" });
    if (error?.code === "23503") return fail("A language or condition is not available. Refresh the page and try again.");
    return fail("Could not enrol the patient. Please check the form and try again.");
  }

  revalidatePath("/hospital", "layout");
  redirect(`/hospital/patients/${data as string}`);
}

export interface SimpleState {
  error: string | null;
  done: string | null;
}

const reassignSchema = z.object({ patientId: z.guid(), workerId: z.guid("Choose a worker") });

export async function reassignPatient(_prev: SimpleState, formData: FormData): Promise<SimpleState> {
  const parsed = reassignSchema.safeParse({ patientId: formData.get("patientId"), workerId: formData.get("workerId") });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid request", done: null };

  const supabase = await createClient();
  const { error } = await supabase.rpc("reassign_patient", {
    p_patient_id: parsed.data.patientId,
    p_worker_id: parsed.data.workerId,
  });
  if (error) {
    return { error: error.code === "42501" ? "Only hospital admins can reassign patients." : "Choose an active worker from this hospital.", done: null };
  }
  revalidatePath("/hospital", "layout");
  revalidatePath("/worker", "layout");
  return { error: null, done: "Patient reassigned. Open alerts moved to the new worker." };
}

const withdrawSchema = z.object({
  patientId: z.guid(),
  consentType: z.enum(["automated_calls", "call_recording"]),
});

export async function withdrawConsent(_prev: SimpleState, formData: FormData): Promise<SimpleState> {
  const parsed = withdrawSchema.safeParse({ patientId: formData.get("patientId"), consentType: formData.get("consentType") });
  if (!parsed.success) return { error: "Invalid request", done: null };

  const supabase = await createClient();
  const { error } = await supabase.rpc("withdraw_consent", {
    p_patient_id: parsed.data.patientId,
    p_consent_type: parsed.data.consentType,
  });
  if (error) return { error: error.code === "23514" ? "This consent was already withdrawn." : "Could not save. Please try again.", done: null };
  revalidatePath("/hospital", "layout");
  revalidatePath("/worker", "layout");
  return {
    error: null,
    done: parsed.data.consentType === "automated_calls" ? "Calls stopped for this patient." : "Calls will no longer be recorded.",
  };
}
