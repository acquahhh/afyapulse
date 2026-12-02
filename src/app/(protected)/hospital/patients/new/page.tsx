import Link from "next/link";
import { EnrolmentForm } from "@/components/enrolment-form";
import { requireRole } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

export default async function NewPatientPage() {
  await requireRole("hospital_admin");
  const supabase = await createClient();
  const [languages, conditions, workers] = await Promise.all([
    supabase.from("languages").select("code, name, native_name").eq("is_active", true).order("name"),
    supabase.from("conditions").select("code, name").eq("is_active", true).order("name"),
    // RLS limits this to the admin's own hospital.
    supabase.from("profiles").select("id, full_name").eq("role", "healthcare_worker").eq("is_active", true).order("full_name"),
  ]);

  return (
    <div className="grid gap-6">
      <Link href="/hospital" className="text-muted-foreground text-sm hover:underline">← Back</Link>
      <h1 className="text-2xl font-semibold">Enrol a patient</h1>
      {(workers.data ?? []).length === 0 ? (
        <p className="text-destructive text-sm">Your hospital has no active healthcare workers yet. Add one before enrolling patients.</p>
      ) : null}
      <EnrolmentForm
        languages={(languages.data ?? []).map((l) => ({ value: l.code, label: l.name === l.native_name ? l.name : `${l.name} (${l.native_name})` }))}
        conditions={(conditions.data ?? []).map((c) => ({ value: c.code, label: c.name }))}
        workers={(workers.data ?? []).map((w) => ({ value: w.id, label: w.full_name }))}
      />
    </div>
  );
}
