import Link from "next/link";
import { PageHeader, StatCard, StatStrip } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { AlertList, ALERT_SELECT, type AlertRow } from "@/components/alert-list";
import { PatientList } from "@/components/patient-list";
import { requireRole } from "@/lib/auth/session";
import { loadWeeklyHistory } from "@/lib/calls/history-query";
import { answeredThisWeek, weekLine } from "@/lib/dashboard";
import { createClient } from "@/lib/supabase/server";

export default async function HospitalDashboard() {
  await requireRole("hospital_admin");
  const supabase = await createClient();
  // RLS limits every query below to this admin's hospital.
  const [hospital, patients, workers, openAlerts, weekly] = await Promise.all([
    supabase.from("hospitals").select("name, timezone").maybeSingle(),
    supabase.from("patients").select("id, full_name, preferred_language, status").order("full_name"),
    supabase.from("profiles").select("*", { count: "exact", head: true }).eq("role", "healthcare_worker"),
    supabase.from("alerts").select(ALERT_SELECT).in("status", ["open", "acknowledged"]).order("created_at", { ascending: false }).limit(200),
    loadWeeklyHistory(supabase),
  ]);
  const tz = (hospital.data?.timezone as string | undefined) ?? "Africa/Kigali";
  const now = new Date();
  const week = answeredThisWeek(weekly.calls, now, tz);

  return (
    <div className="grid gap-6">
      <PageHeader eyebrow={weekLine(now, tz)} title={hospital.data?.name ?? "Your hospital"}>
        <Button asChild>
          <Link href="/hospital/patients/new">Enrol patient</Link>
        </Button>
      </PageHeader>
      <StatStrip>
        <StatCard label="Patients" value={patients.data?.length ?? 0} />
        <StatCard label="Healthcare workers" value={workers.count ?? 0} />
        <StatCard label="Alerts to handle" value={new Set((openAlerts.data ?? []).map((a) => a.call_id)).size} />
        <StatCard
          label="Answered this week"
          value={week.answered}
          note={week.called ? `of ${week.called} called so far` : "No calls yet this week"}
        />
      </StatStrip>
      <AlertList alerts={(openAlerts.data ?? []) as unknown as AlertRow[]} basePath="/hospital" timeZone={tz} />
      <PatientList patients={patients.data ?? []} basePath="/hospital" history={weekly.history} />
    </div>
  );
}
