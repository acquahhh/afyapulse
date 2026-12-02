import Link from "next/link";
import { PriorityBadge } from "@/components/priority-badge";
import { ALERT_LABEL, label, PRIORITY_RANK } from "@/lib/labels";

export interface AlertRow {
  id: string;
  call_id: string;
  alert_type: string;
  priority: string;
  status: string;
  created_at: string;
  patient: { id: string; full_name: string } | null;
}

/** Open alerts, one row per call, most serious first. */
export function AlertList({ alerts, basePath }: { alerts: AlertRow[]; basePath: string }) {
  const byCall = new Map<string, { patient: AlertRow["patient"]; priority: string; types: string[]; createdAt: string; handled: boolean }>();
  for (const a of alerts) {
    const g = byCall.get(a.call_id) ?? { patient: a.patient, priority: a.priority, types: [], createdAt: a.created_at, handled: true };
    g.types.push(a.alert_type);
    if (a.status === "open") g.handled = false;
    if ((PRIORITY_RANK[a.priority] ?? 0) > (PRIORITY_RANK[g.priority] ?? 0)) g.priority = a.priority;
    byCall.set(a.call_id, g);
  }
  const rows = [...byCall.entries()].sort(
    ([, a], [, b]) => (PRIORITY_RANK[b.priority] ?? 0) - (PRIORITY_RANK[a.priority] ?? 0) || b.createdAt.localeCompare(a.createdAt),
  );

  return (
    <section className="bg-background rounded-xl border">
      <h2 className="border-b px-4 py-3 font-medium">Alerts to handle</h2>
      {rows.length === 0 ? (
        <p className="text-muted-foreground px-4 py-6 text-sm">Nothing to handle. Well done.</p>
      ) : (
        <ul className="divide-y" data-testid="alert-list">
          {rows.map(([callId, g]) => (
            <li key={callId} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <PriorityBadge priority={g.priority} />
              {g.patient ? (
                <Link href={`${basePath}/patients/${g.patient.id}`} className="font-medium hover:underline">
                  {g.patient.full_name}
                </Link>
              ) : (
                <span className="font-medium">Unknown patient</span>
              )}
              <span className="text-muted-foreground text-sm">{g.types.map((t) => label(ALERT_LABEL, t)).join(" · ")}</span>
              {g.handled ? <span className="ml-auto text-xs font-medium">Being handled</span> : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export const ALERT_SELECT = "id, call_id, alert_type, priority, status, created_at, patient:patients(id, full_name)";
