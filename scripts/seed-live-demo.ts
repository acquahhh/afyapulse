/**
 * Add clearly fake demo data and two reviewer logins to a cloud AfyaPulse project, then run one
 * round of simulated (mock) check-in calls so the dashboards have alerts to show.
 *   npm run demo:live
 * Uses NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY from .env.local, like admin:create.
 * Patient phone numbers are in the UK range reserved for TV and film (+44 7700 900xxx), so no real
 * person can ever be dialled, even if the app is later switched to live calls.
 * Prints each reviewer password once. Safe to run only once per project.
 */
import { runScheduler } from "@/lib/calls/scheduler";
import { generateTempPassword } from "@/lib/staff/password";
import { createAdminClient } from "@/lib/supabase/admin";
import { getVoiceProviderMode } from "@/lib/telephony/mock";

const ORG_NAME = "AfyaPulse Demo Network (fake data)";

if (getVoiceProviderMode() !== "mock") {
  console.error("Run this with VOICE_PROVIDER_MODE=mock (the default) so no real calls are placed.");
  process.exit(1);
}

const db = createAdminClient();

function fail(step: string, message: string | undefined): never {
  console.error(`Could not ${step}: ${message ?? "unknown error"}`);
  process.exit(1);
}

const existing = await db.from("organizations").select("id").eq("name", ORG_NAME).maybeSingle();
if (existing.error) fail("read organizations", existing.error.message);
if (existing.data) {
  console.log(`Demo data is already in this project ("${ORG_NAME}"). Nothing was changed.`);
  process.exit(0);
}

const org = await db.from("organizations").insert({ name: ORG_NAME }).select("id").single();
if (org.error) fail("create the demo organization", org.error.message);

const hospital = await db
  .from("hospitals")
  .insert({ organization_id: org.data.id, name: "Demo District Hospital (fake data)", district: "Demo" })
  .select("id")
  .single();
if (hospital.error) fail("create the demo hospital", hospital.error.message);
const hospitalId = hospital.data.id;

const logins = [
  { email: "reviewer-admin@afyapulse.test", fullName: "Reviewer Admin (demo)", role: "hospital_admin" },
  { email: "reviewer-worker@afyapulse.test", fullName: "Reviewer Health Worker (demo)", role: "healthcare_worker" },
] as const;

const created: { email: string; role: string; password: string; id: string }[] = [];
for (const login of logins) {
  const password = generateTempPassword();
  const user = await db.auth.admin.createUser({ email: login.email, password, email_confirm: true });
  if (user.error || !user.data.user) fail(`create the login ${login.email}`, user.error?.message);
  const profile = await db.from("profiles").insert({
    id: user.data.user.id,
    role: login.role,
    hospital_id: hospitalId,
    full_name: login.fullName,
    email: login.email,
  });
  if (profile.error) fail(`create the profile for ${login.email}`, profile.error.message);
  created.push({ email: login.email, role: login.role, password, id: user.data.user.id });
}
const workerId = created.find((c) => c.role === "healthcare_worker")!.id;

const patients = [
  { full_name: "Demo Patient Amani", phone: "+447700900001", preferred_language: "en", sex: "male", conditions: ["hypertension"], meds: [["Amlodipine", "5 mg", "once daily"]] },
  { full_name: "Demo Patient Belise", phone: "+447700900002", preferred_language: "en", sex: "female", conditions: ["diabetes"], meds: [["Metformin", "500 mg", "twice daily"]] },
  { full_name: "Demo Patient Cyusa", phone: "+447700900003", preferred_language: "en", sex: "male", conditions: ["hypertension", "diabetes"], meds: [["Amlodipine", "10 mg", "once daily"], ["Metformin", "850 mg", "twice daily"]] },
  { full_name: "Demo Patient Dusabe", phone: "+447700900004", preferred_language: "en", sex: "female", conditions: ["hypertension"], meds: [["Hydrochlorothiazide", "25 mg", "once daily"]] },
];

for (const [i, p] of patients.entries()) {
  const row = await db
    .from("patients")
    .insert({ hospital_id: hospitalId, full_name: p.full_name, phone: p.phone, preferred_language: p.preferred_language, sex: p.sex })
    .select("id")
    .single();
  if (row.error) fail(`create ${p.full_name}`, row.error.message);
  const patientId = row.data.id;

  const results = await Promise.all([
    db.from("patient_conditions").insert(p.conditions.map((condition_code) => ({ patient_id: patientId, condition_code }))),
    db.from("patient_assignments").insert({ patient_id: patientId, worker_id: workerId }),
    db.from("consents").insert(
      ["automated_calls", "call_recording"].map((consent_type) => ({
        subject: "patient",
        patient_id: patientId,
        consent_type,
        granted: true,
        method: "written",
        recorded_by: workerId,
      })),
    ),
    db.from("call_schedules").insert({ patient_id: patientId, day_of_week: 2, local_time: "10:00" }),
    db.from("appointments").insert({ patient_id: patientId, scheduled_at: new Date(Date.now() + (6 + i * 3) * 86_400_000).toISOString() }),
    db.from("medications").insert(p.meds.map(([name, dose, frequency]) => ({ patient_id: patientId, name, dose, frequency }))),
  ]);
  const failed = results.find((r) => r.error);
  if (failed?.error) fail(`add details for ${p.full_name}`, failed.error.message);
}

const summary = await runScheduler({ ignoreSchedule: true });
console.log(`Demo data added to ${process.env.NEXT_PUBLIC_SUPABASE_URL}`);
console.log(`Simulated check-in calls: ${summary.calls.length} (mock mode, nobody was dialled).`);
console.log("Reviewer logins (passwords are shown only once):");
for (const c of created) console.log(`  ${c.email}  ${c.password}  (${c.role.replace("_", " ")})`);
