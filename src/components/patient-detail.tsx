import Link from "next/link";
import { notFound } from "next/navigation";
import { PriorityBadge } from "@/components/priority-badge";
import { ReassignForm, WithdrawConsentButton } from "@/components/care-settings";
import { TriageForm } from "@/components/triage-form";
import { createClient } from "@/lib/supabase/server";
import { ALERT_LABEL, ANSWER_LABEL, CALL_STATUS_LABEL, label, QUESTION_LABEL } from "@/lib/labels";

type OneOrMany<T> = T | T[] | null;
const one = <T,>(v: OneOrMany<T>): T | null => (Array.isArray(v) ? (v[0] ?? null) : v);
const many = <T,>(v: OneOrMany<T>): T[] => (Array.isArray(v) ? v : v ? [v] : []);

const QUESTION_ORDER = Object.keys(QUESTION_LABEL);

function formatDate(iso: string | null, tz: string) {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: tz }).format(new Date(iso));
}

interface CallRow {
  id: string;
  cycle_key: string;
  attempt_number: number;
  status: string;
  scheduled_for: string;
  started_at: string | null;
  failure_reason: string | null;
  recording_url: string | null;
  call_responses: OneOrMany<{ question_key: string; answer_text: string | null }>;
  risk_assessments: OneOrMany<{ priority: string; reasons: string[] }>;
  alerts: OneOrMany<{
    alert_type: string;
    status: string;
    alert_notes: OneOrMany<{ body: string; created_at: string; author: OneOrMany<{ full_name: string }> }>;
  }>;
}

/** Patient record + call history. RLS decides whether the viewer may see it. */
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const CONSENT_LABEL: Record<string, string> = {
  automated_calls: "Weekly automated calls",
  call_recording: "Call recording",
  data_processing: "Sharing answers with the care team",
  voice_cloning: "Voice cloning",
};

export async function PatientDetail({ patientId, backHref, canManage = false }: { patientId: string; backHref: string; canManage?: boolean }) {
  const supabase = await createClient();
  const { data: patient } = await supabase
    .from("patients")
    .select(
      "id, full_name, phone, preferred_language, status, hospital:hospitals(name, timezone), patient_conditions(condition_code), medications(name, dose, frequency, is_active), appointments(scheduled_at, status), patient_assignments(is_active, worker:profiles(id, full_name)), call_schedules(day_of_week, local_time, is_active), consents(consent_type, granted, revoked_at, granted_at)",
    )
    .eq("id", patientId)
    .maybeSingle();
  if (!patient) notFound();

  const hospital = one(patient.hospital as OneOrMany<{ name: string; timezone: string }>);
  const tz = hospital?.timezone ?? "Africa/Kigali";
  const conditions = many(patient.patient_conditions as OneOrMany<{ condition_code: string }>).map((c) => c.condition_code);
  const meds = many(patient.medications as OneOrMany<{ name: string; dose: string | null; frequency: string | null; is_active: boolean }>).filter((m) => m.is_active);
  const nextAppt = many(patient.appointments as OneOrMany<{ scheduled_at: string; status: string }>)
    .filter((a) => a.status === "scheduled" && a.scheduled_at > new Date().toISOString())
    .sort((a, b) => a.scheduled_at.localeCompare(b.scheduled_at))[0];

  const assignment = many(patient.patient_assignments as OneOrMany<{ is_active: boolean; worker: OneOrMany<{ id: string; full_name: string }> }>)
    .find((a) => a.is_active);
  const worker = assignment ? one(assignment.worker) : null;
  const schedule = many(patient.call_schedules as OneOrMany<{ day_of_week: number; local_time: string; is_active: boolean }>).find((c) => c.is_active);
  const consents = many(patient.consents as OneOrMany<{ consent_type: string; granted: boolean; revoked_at: string | null; granted_at: string }>)
    .filter((c) => c.consent_type in CONSENT_LABEL && c.consent_type !== "voice_cloning")
    .sort((a, b) => a.consent_type.localeCompare(b.consent_type) || b.granted_at.localeCompare(a.granted_at));
  // Newest record per consent type (consents are sorted newest first within each type).
  const latestByType = new Map<string, (typeof consents)[number]>();
  for (const c of consents) if (!latestByType.has(c.consent_type)) latestByType.set(c.consent_type, c);
  const latestConsent = [...latestByType.values()];
  const callsActive = latestConsent.some((c) => c.consent_type === "automated_calls" && c.granted && !c.revoked_at);
  const workers = canManage
    ? ((await supabase.from("profiles").select("id, full_name").eq("role", "healthcare_worker").eq("is_active", true).order("full_name")).data ?? [])
    : [];

  const { data: callData } = await supabase
    .from("calls")
    .select(
      "id, cycle_key, attempt_number, status, scheduled_for, started_at, failure_reason, recording_url, call_responses(question_key, answer_text), risk_assessments(priority, reasons), alerts(alert_type, status, alert_notes(body, created_at, author:profiles(full_name)))",
    )
    .eq("patient_id", patientId)
    .order("scheduled_for", { ascending: false })
    .limit(10);
  const calls = (callData ?? []) as CallRow[];

  return (
    <div className="grid gap-6">
      <Link href={backHref} className="text-muted-foreground text-sm hover:underline">
        ← Back
      </Link>
      <section className="bg-background grid gap-3 rounded-xl border p-4 sm:grid-cols-2">
        <div>
          <h1 className="text-2xl font-semibold">{patient.full_name}</h1>
          <p className="text-muted-foreground text-sm">
            {hospital?.name} · {patient.phone} · language: {String(patient.preferred_language).toUpperCase()}
          </p>
          <p className="mt-2 text-sm capitalize">{conditions.join(", ") || "No conditions recorded"}</p>
        </div>
        <div className="text-sm">
          <p>
            <span className="text-muted-foreground">Next appointment: </span>
            {nextAppt ? formatDate(nextAppt.scheduled_at, tz) : "none scheduled"}
          </p>
          <p className="mt-1 text-muted-foreground">Current medicines (recorded by clinicians):</p>
          <ul className="list-inside list-disc">
            {meds.length ? meds.map((m) => <li key={m.name}>{[m.name, m.dose, m.frequency].filter(Boolean).join(" · ")}</li>) : <li>none recorded</li>}
          </ul>
        </div>
      </section>

      <section className="bg-background grid gap-4 rounded-xl border p-4 text-sm sm:grid-cols-3" data-testid="care-settings">
        <div className="grid content-start gap-1">
          <h2 className="font-medium">Healthcare worker</h2>
          <p data-testid="assigned-worker">{worker?.full_name ?? "Not assigned"}</p>
          {canManage ? <ReassignForm patientId={patient.id} currentWorkerId={worker?.id ?? null} workers={workers} /> : null}
        </div>
        <div className="grid content-start gap-1">
          <h2 className="font-medium">Weekly call</h2>
          <p data-testid="call-slot">
            {!callsActive
              ? "Stopped (no consent)"
              : schedule
                ? `${DAYS[schedule.day_of_week]}s at ${schedule.local_time.slice(0, 5)}`
                : "No call time set"}
          </p>
        </div>
        <div className="grid content-start gap-1">
          <h2 className="font-medium">Consent</h2>
          <ul className="grid gap-1" data-testid="consents">
            {latestConsent.map((c) => {
              const active = c.granted && !c.revoked_at;
              return (
                <li key={c.consent_type} className="flex flex-wrap items-center gap-2">
                  <span className={active ? "" : "text-muted-foreground line-through"}>{CONSENT_LABEL[c.consent_type]}</span>
                  {active && (c.consent_type === "automated_calls" || c.consent_type === "call_recording") ? (
                    <WithdrawConsentButton patientId={patient.id} consentType={c.consent_type} label={CONSENT_LABEL[c.consent_type] ?? c.consent_type} />
                  ) : null}
                  {!active ? <span className="text-muted-foreground text-xs">withdrawn</span> : null}
                </li>
              );
            })}
            {latestConsent.length === 0 ? <li className="text-muted-foreground">None recorded</li> : null}
          </ul>
        </div>
      </section>

      <section className="grid gap-4">
        <h2 className="text-lg font-medium">Check-in calls</h2>
        {calls.length === 0 ? <p className="text-muted-foreground text-sm">No calls yet.</p> : null}
        {calls.map((c) => {
          const risk = one(c.risk_assessments);
          const responses = many(c.call_responses).sort(
            (a, b) => QUESTION_ORDER.indexOf(a.question_key) - QUESTION_ORDER.indexOf(b.question_key),
          );
          const alerts = many(c.alerts);
          const active = alerts.filter((a) => a.status === "open" || a.status === "acknowledged");
          const closed = alerts.find((a) => a.status === "resolved" || a.status === "dismissed");
          // The same note is stored on every alert of the call; show it once.
          const notes = [
            ...new Map(
              alerts
                .flatMap((a) => many(a.alert_notes))
                .map((n) => [`${n.created_at}|${n.body}`, { ...n, author: one(n.author)?.full_name ?? "Staff" }]),
            ).values(),
          ].sort((a, b) => a.created_at.localeCompare(b.created_at));
          return (
            <article key={c.id} className="bg-background rounded-xl border" data-testid="call-card">
              <header className="flex flex-wrap items-center gap-3 border-b px-4 py-3">
                <span className="font-medium">{formatDate(c.started_at ?? c.scheduled_for, tz)}</span>
                <span className="text-muted-foreground text-sm">
                  Week {c.cycle_key.split("-W")[1]} · attempt {c.attempt_number} · {label(CALL_STATUS_LABEL, c.status)}
                  {c.failure_reason === "patient_declined" ? " (patient ended the call)" : ""}
                </span>
                {risk ? <PriorityBadge priority={risk.priority} /> : null}
                {c.recording_url ? <span className="text-muted-foreground text-xs">● recorded</span> : null}
                {active.length ? (
                  <span className="text-xs font-medium" data-testid="triage-status">
                    {active.some((a) => a.status === "open") ? "Needs action" : "Being handled"}
                  </span>
                ) : closed ? (
                  <span className="text-xs font-medium text-emerald-700" data-testid="triage-status">
                    {closed.status === "resolved" ? "Resolved" : "Closed (not needed)"}
                  </span>
                ) : null}
              </header>
              {responses.length ? (
                <dl className="grid gap-x-6 gap-y-2 px-4 py-3 text-sm sm:grid-cols-[max-content_1fr]">
                  {responses.map((r) => (
                    <div key={r.question_key} className="contents">
                      <dt className="text-muted-foreground">{label(QUESTION_LABEL, r.question_key)}</dt>
                      <dd>
                        {r.question_key === "wellbeing" ? (
                          <q className="italic">{r.answer_text}</q>
                        ) : r.answer_text === null ? (
                          <span className="text-muted-foreground">no answer</span>
                        ) : (
                          label(ANSWER_LABEL, r.answer_text)
                        )}
                      </dd>
                    </div>
                  ))}
                </dl>
              ) : null}
              {risk?.reasons.length || alerts.length ? (
                <footer className="border-t px-4 py-3 text-sm">
                  {alerts.length ? (
                    <p>
                      <span className="text-muted-foreground">Alerts: </span>
                      {alerts.map((a) => label(ALERT_LABEL, a.alert_type)).join(" · ")}
                    </p>
                  ) : null}
                  {risk?.reasons.length ? (
                    <ul className="text-muted-foreground mt-1 list-inside list-disc">
                      {risk.reasons.map((r) => (
                        <li key={r}>{r}</li>
                      ))}
                    </ul>
                  ) : null}
                </footer>
              ) : null}
              {notes.length ? (
                <ul className="grid gap-1 border-t px-4 py-3 text-sm" data-testid="alert-notes">
                  {notes.map((n) => (
                    <li key={`${n.created_at}|${n.body}`}>
                      <span className="text-muted-foreground">
                        {formatDate(n.created_at, tz)} · {n.author}:
                      </span>{" "}
                      {n.body}
                    </li>
                  ))}
                </ul>
              ) : null}
              {active.length ? (
                <div className="border-t px-4 py-3">
                  <TriageForm callId={c.id} canAcknowledge={active.some((a) => a.status === "open")} />
                </div>
              ) : null}
            </article>
          );
        })}
      </section>
    </div>
  );
}
