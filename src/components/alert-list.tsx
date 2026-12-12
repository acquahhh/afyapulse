import Link from "next/link";
import { Button } from "@/components/ui/button";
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

function flaggedAt(iso: string, timeZone: string) {
  const fmt = (d: Date, opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { timeZone, ...opts }).format(d);
  const at = new Date(iso);
  const sameDay = fmt(at, { dateStyle: "short" }) === fmt(new Date(), { dateStyle: "short" });
  const time = fmt(at, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  return sameDay ? `Today ${time}` : `${fmt(at, { day: "numeric", month: "short" })} ${time}`;
}

/** Open alerts, one row per call, most serious first. */
export function AlertList({ alerts, basePath, timeZone = "Africa/Kigali" }: { alerts: AlertRow[]; basePath: string; timeZone?: string }) {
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
  const waiting = rows.filter(([, g]) => !g.handled).length;

  return (
    <section className="panel">
      <header className="flex flex-wrap items-baseline justify-between gap-2 border-b px-5 py-4">
        <h2 className="text-base font-semibold">Needs you today</h2>
        <p className="meta">{rows.length === 0 ? "All clear" : `${waiting} waiting · ${rows.length - waiting} in hand`}</p>
      </header>
      {rows.length === 0 ? (
        <p className="text-muted-foreground px-5 py-8 text-sm">Nothing to handle. Every patient who answered this week is fine.</p>
      ) : (
        <ul className="divide-line-soft divide-y" data-testid="alert-list">
          {rows.map(([callId, g]) => (
            <li key={callId} className="grid gap-x-4 gap-y-2 px-5 py-4 sm:grid-cols-[108px_1fr_auto] sm:items-center">
              <div>
                <PriorityBadge priority={g.priority} />
              </div>
              <div className="min-w-0">
                {g.patient ? (
                  <Link href={`${basePath}/patients/${g.patient.id}`} className="font-medium hover:underline">
                    {g.patient.full_name}
                  </Link>
                ) : (
                  <span className="font-medium">Unknown patient</span>
                )}
                <p className="text-ink-2 mt-0.5 text-sm">{g.types.map((t) => label(ALERT_LABEL, t)).join(" · ")}</p>
              </div>
              <div className="flex items-center gap-3 sm:justify-end">
                <span className="meta">{g.handled ? "Being handled" : `Flagged ${flaggedAt(g.createdAt, timeZone)}`}</span>
                {g.patient ? (
                  <Button asChild size="sm" variant={g.handled ? "outline" : "default"}>
                    <Link href={`${basePath}/patients/${g.patient.id}`} aria-label={`Open call for ${g.patient.full_name}`}>
                      Open call
                    </Link>
                  </Button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export const ALERT_SELECT = "id, call_id, alert_type, priority, status, created_at, patient:patients(id, full_name)";
