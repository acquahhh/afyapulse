import { StatCard } from "@/components/app-shell";
import { AlertList, ALERT_SELECT, type AlertRow } from "@/components/alert-list";
import { PatientList } from "@/components/patient-list";
import { requireRole } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

export default async function WorkerDashboard() {
  await requireRole("healthcare_worker");
  const supabase = await createClient();
  // RLS returns only patients actively assigned to this worker.
  const [patients, openAlerts] = await Promise.all([
    supabase.from("patients").select("id, full_name, preferred_language, status").order("full_name"),
    supabase.from("alerts").select(ALERT_SELECT).in("status", ["open", "acknowledged"]).order("created_at", { ascending: false }).limit(200),
  ]);

  return (
    <div className="grid gap-6">
      <h1 className="text-2xl font-semibold">My patients</h1>
      <div className="grid gap-4 sm:grid-cols-2">
        <StatCard label="Assigned patients" value={patients.data?.length ?? 0} />
        <StatCard label="Alerts to handle" value={new Set((openAlerts.data ?? []).map((a) => a.call_id)).size} />
      </div>
      <AlertList alerts={(openAlerts.data ?? []) as unknown as AlertRow[]} basePath="/worker" />
      <PatientList patients={patients.data ?? []} basePath="/worker" />
    </div>
  );
}
