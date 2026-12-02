import { StatCard } from "@/components/app-shell";
import { PatientList } from "@/components/patient-list";
import { requireRole } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

export default async function HospitalDashboard() {
  await requireRole("hospital_admin");
  const supabase = await createClient();
  // RLS limits every query below to this admin's hospital.
  const [hospital, patients, workers, openAlerts] = await Promise.all([
    supabase.from("hospitals").select("name").maybeSingle(),
    supabase.from("patients").select("id, full_name, preferred_language, status").order("full_name"),
    supabase.from("profiles").select("*", { count: "exact", head: true }).eq("role", "healthcare_worker"),
    supabase.from("alerts").select("*", { count: "exact", head: true }).eq("status", "open"),
  ]);

  return (
    <div className="grid gap-6">
      <h1 className="text-2xl font-semibold">{hospital.data?.name ?? "Your hospital"}</h1>
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Patients" value={patients.data?.length ?? 0} />
        <StatCard label="Healthcare workers" value={workers.count ?? 0} />
        <StatCard label="Open alerts" value={openAlerts.count ?? 0} />
      </div>
      <PatientList patients={patients.data ?? []} />
    </div>
  );
}
