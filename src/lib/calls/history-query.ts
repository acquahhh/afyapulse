import "server-only";
import type { createClient } from "@/lib/supabase/server";
import { weeklyOutcomes, type CallForHistory, type WeekResult } from "./history";

type Client = Awaited<ReturnType<typeof createClient>>;

interface CallRow {
  patient_id: string;
  cycle_key: string;
  status: string;
  scheduled_for: string;
  risk_assessments: { priority: string } | { priority: string }[] | null;
}

/**
 * Weekly call outcomes for the dashboard strip, per patient. RLS limits the
 * rows to patients the viewer may see.
 */
export async function loadWeeklyHistory(supabase: Client, weeks = 8) {
  const since = new Date(Date.now() - (weeks + 1) * 7 * 86_400_000).toISOString();
  const { data } = await supabase
    .from("calls")
    .select("patient_id, cycle_key, status, scheduled_for, risk_assessments(priority)")
    .gte("scheduled_for", since)
    .order("scheduled_for", { ascending: false })
    .limit(5000);

  const byPatient = new Map<string, CallForHistory[]>();
  for (const row of (data ?? []) as CallRow[]) {
    const risk = Array.isArray(row.risk_assessments) ? row.risk_assessments[0] : row.risk_assessments;
    const list = byPatient.get(row.patient_id) ?? [];
    list.push({ cycle_key: row.cycle_key, status: row.status, scheduled_for: row.scheduled_for, priority: risk?.priority ?? null });
    byPatient.set(row.patient_id, list);
  }
  const history = new Map<string, WeekResult[]>();
  for (const [id, calls] of byPatient) history.set(id, weeklyOutcomes(calls, weeks));
  return { history, calls: byPatient };
}
