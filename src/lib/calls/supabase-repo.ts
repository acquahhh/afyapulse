import type { SupabaseClient } from "@supabase/supabase-js";
import { CONDITIONS } from "@/lib/risk/schema";
import type { AnswerType, QuestionTemplate, ScriptState } from "./script";
import type { CallJob, CallResult, Condition, LiveCall, LiveCallRepository } from "./types";

const isCondition = (c: unknown): c is Condition => (CONDITIONS as readonly unknown[]).includes(c);

function check<T>(res: { data: T; error: { message: string } | null }, what: string): T {
  if (res.error) throw new Error(`${what}: ${res.error.message}`);
  return res.data;
}

/** CallRepository backed by Supabase. Must be given a service-role client. */
export class SupabaseCallRepository implements LiveCallRepository {
  constructor(
    private readonly db: SupabaseClient,
    /** Public address of this app; recorded prompts are served from it. */
    private readonly publicBaseUrl: string | undefined = process.env.PUBLIC_BASE_URL,
  ) {}

  async enqueueDueCalls(now: Date, ignoreSchedule: boolean): Promise<number> {
    const data = check(
      await this.db.rpc("enqueue_due_calls", { p_now: now.toISOString(), p_ignore_schedule: ignoreSchedule }),
      "enqueue_due_calls",
    );
    return Number(data ?? 0);
  }

  async claimDueCalls(now: Date, limit: number): Promise<string[]> {
    const data = check(await this.db.rpc("claim_due_calls", { p_now: now.toISOString(), p_limit: limit }), "claim_due_calls");
    return ((data ?? []) as unknown[]).map((row) =>
      typeof row === "string" ? row : String((row as Record<string, unknown>).claim_due_calls),
    );
  }

  async loadJob(callId: string): Promise<CallJob> {
    const call = check(
      await this.db
        .from("calls")
        .select("id, patient_id, language_code, patient:patients(phone, hospital:hospitals(name, timezone), patient_conditions(condition_code))")
        .eq("id", callId)
        .single(),
      "load call",
    ) as unknown as {
      id: string;
      patient_id: string;
      language_code: string;
      patient: { phone: string; hospital: { name: string; timezone: string }; patient_conditions: { condition_code: string }[] };
    };

    const [appointment, consent, templates] = await Promise.all([
      this.db
        .from("appointments")
        .select("scheduled_at")
        .eq("patient_id", call.patient_id)
        .eq("status", "scheduled")
        .gt("scheduled_at", new Date().toISOString())
        .order("scheduled_at")
        .limit(1)
        .maybeSingle(),
      this.db
        .from("consents")
        .select("id")
        .eq("patient_id", call.patient_id)
        .eq("consent_type", "call_recording")
        .eq("granted", true)
        .is("revoked_at", null)
        .limit(1)
        .maybeSingle(),
      this.loadTemplates(call.language_code),
    ]);

    const conditions = call.patient.patient_conditions.map((c) => c.condition_code).filter(isCondition);
    return {
      callId: call.id,
      patientId: call.patient_id,
      phone: call.patient.phone,
      languageCode: call.language_code,
      conditions: conditions.length ? conditions : ["hypertension"],
      hospitalName: call.patient.hospital.name,
      timezone: call.patient.hospital.timezone,
      nextAppointmentAt: (check(appointment, "load appointment") as { scheduled_at: string } | null)?.scheduled_at ?? null,
      recordingConsent: Boolean(check(consent, "load consent")),
      templates,
    };
  }

  private async loadTemplates(languageCode: string): Promise<QuestionTemplate[]> {
    const load = async (lang: string) =>
      check(
        await this.db
          .from("question_templates")
          .select("question_key, answer_type, prompt_text, options, sort_order, audio_url, audio_path, audio_updated_at")
          .eq("language_code", lang)
          .is("condition_code", null)
          .eq("is_active", true),
        "load questions",
      ) as { question_key: string; answer_type: AnswerType; prompt_text: string; options: Record<string, string>; sort_order: number; audio_url: string | null; audio_path: string | null; audio_updated_at: string | null }[];

    let rows = await load(languageCode);
    if (rows.length === 0 && languageCode !== "en") rows = await load("en");
    return rows.map((r) => ({
      key: r.question_key,
      answerType: r.answer_type,
      text: r.prompt_text,
      options: r.options,
      sortOrder: r.sort_order,
      audioUrl: r.audio_url ?? (r.audio_path ? this.recordingUrl(languageCode, r.question_key, r.audio_updated_at) : null),
    }));
  }

  /** URL Africa's Talking fetches a recording from (null if the app has no public address). */
  private recordingUrl(languageCode: string, key: string, updatedAt: string | null): string | null {
    if (!this.publicBaseUrl?.startsWith("https://")) return null;
    const version = updatedAt ? `?v=${new Date(updatedAt).getTime()}` : "";
    return `${this.publicBaseUrl}/api/audio/${languageCode}/${key}${version}`;
  }

  async recordResult(result: CallResult): Promise<void> {
    check(await this.db.rpc("record_call_result", { p_result: result }), "record_call_result");
  }

  async markDialing(callId: string, providerCallId: string, provider = "africastalking"): Promise<void> {
    check(
      await this.db.from("calls").update({ status: "ringing", provider, provider_call_id: providerCallId }).eq("id", callId),
      "mark dialing",
    );
  }

  async findLiveCall(sessionId: string, clientRequestId: string | null, provider = "africastalking"): Promise<LiveCall | null> {
    const cols = "id, status, script_state, started_at";
    let row = check(
      await this.db.from("calls").select(cols).eq("provider", provider).eq("provider_call_id", sessionId).maybeSingle(),
      "find call",
    ) as { id: string; status: string; script_state: ScriptState | null; started_at: string | null } | null;
    if (!row && clientRequestId && /^[0-9a-f-]{36}$/i.test(clientRequestId)) {
      row = check(
        await this.db.from("calls").select(cols).eq("provider", provider).eq("id", clientRequestId).maybeSingle(),
        "find call",
      ) as typeof row;
    }
    return row ? { callId: row.id, status: row.status, scriptState: row.script_state, startedAt: row.started_at } : null;
  }

  async saveScriptState(callId: string, state: ScriptState, startedAt?: Date): Promise<void> {
    check(
      await this.db
        .from("calls")
        .update({ script_state: state, status: "in_progress", ...(startedAt ? { started_at: startedAt.toISOString() } : {}) })
        .eq("id", callId),
      "save script state",
    );
  }
}
