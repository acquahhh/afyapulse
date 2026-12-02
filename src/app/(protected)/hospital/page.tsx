import Link from "next/link";
import { StatCard } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { AlertList, ALERT_SELECT, type AlertRow } from "@/components/alert-list";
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
    supabase.from("alerts").select(ALERT_SELECT).in("status", ["open", "acknowledged"]).order("created_at", { ascending: false }).limit(200),
  ]);

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">{hospital.data?.name ?? "Your hospital"}</h1>
        <Button asChild>
          <Link href="/hospital/patients/new">Enrol patient</Link>
        </Button>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Patients" value={patients.data?.length ?? 0} />
        <StatCard label="Healthcare workers" value={workers.count ?? 0} />
        <StatCard label="Alerts to handle" value={new Set((openAlerts.data ?? []).map((a) => a.call_id)).size} />
      </div>
      <AlertList alerts={(openAlerts.data ?? []) as unknown as AlertRow[]} basePath="/hospital" />
      <PatientList patients={patients.data ?? []} basePath="/hospital" />
    </div>
  );
}
