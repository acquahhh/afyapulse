import { PageHeader, StatCard, StatStrip } from "@/components/app-shell";
import { AlertList, ALERT_SELECT, type AlertRow } from "@/components/alert-list";
import { PatientList } from "@/components/patient-list";
import { requireRole } from "@/lib/auth/session";
import { loadWeeklyHistory } from "@/lib/calls/history-query";
import { answeredThisWeek, weekLine } from "@/lib/dashboard";
import { createClient } from "@/lib/supabase/server";

function greeting(now: Date, timeZone: string) {
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone, hour: "numeric", hourCycle: "h23" }).format(now));
  return hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
}

export default async function WorkerDashboard() {
  const profile = await requireRole("healthcare_worker");
  const supabase = await createClient();
  // RLS returns only patients actively assigned to this worker.
  const [hospital, patients, openAlerts, weekly] = await Promise.all([
    supabase.from("hospitals").select("timezone").maybeSingle(),
    supabase.from("patients").select("id, full_name, preferred_language, status").order("full_name"),
    supabase.from("alerts").select(ALERT_SELECT).in("status", ["open", "acknowledged"]).order("created_at", { ascending: false }).limit(200),
    loadWeeklyHistory(supabase),
  ]);
  const tz = (hospital.data?.timezone as string | undefined) ?? "Africa/Kigali";
  const now = new Date();
  const week = answeredThisWeek(weekly.calls, now, tz);
  const firstName = profile.fullName.split(/\s+/)[0] ?? profile.fullName;

  return (
    <div className="grid gap-6">
      <PageHeader eyebrow={`${weekLine(now, tz)} · ${greeting(now, tz)}, ${firstName}`} title="My patients" />
      <StatStrip>
        <StatCard label="Assigned patients" value={patients.data?.length ?? 0} />
        <StatCard label="Alerts to handle" value={new Set((openAlerts.data ?? []).map((a) => a.call_id)).size} />
        <StatCard
          label="Answered this week"
          value={week.answered}
          note={week.called ? `of ${week.called} called so far` : "No calls yet this week"}
        />
      </StatStrip>
      <AlertList alerts={(openAlerts.data ?? []) as unknown as AlertRow[]} basePath="/worker" timeZone={tz} />
      <PatientList patients={patients.data ?? []} basePath="/worker" history={weekly.history} />
    </div>
  );
}
