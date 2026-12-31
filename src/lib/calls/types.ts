import type { CONDITIONS, CheckInExtraction } from "@/lib/risk/schema";
import type { AlertType, Priority } from "@/lib/risk/engine";
import type { PatientInput, QuestionTemplate, ScriptAction, ScriptState } from "./script";

export type Condition = (typeof CONDITIONS)[number];

/** Everything the engine needs to run one call. */
export interface CallJob {
  callId: string;
  patientId: string;
  phone: string;
  languageCode: string;
  conditions: Condition[];
  hospitalName: string;
  timezone: string;
  /** ISO timestamp of the next scheduled appointment, or null. */
  nextAppointmentAt: string | null;
  recordingConsent: boolean;
  templates: QuestionTemplate[];
}

/** A connected phone call the script can talk through. */
export interface CallSession {
  providerCallId: string;
  /** Say/ask something and wait for the patient's input. */
  respond(action: ScriptAction): Promise<PatientInput>;
  /** Stop recording and hang up. Returns the recording URL if one was made. */
  end(): Promise<{ recordingUrl: string | null }>;
}

export type DialOutcome =
  | { answered: true; session: CallSession }
  | { answered: false; status: "no_answer" | "busy" | "failed"; providerCallId: string | null; reason: string };

/** Places a call. Mock now; a live dialer wraps a TelephonyProvider later. */
export interface CallDialer {
  readonly name: string;
  dial(job: CallJob, opts: { record: boolean }): Promise<DialOutcome>;
}

export interface CallResult {
  call_id: string;
  status: "completed" | "no_answer" | "busy" | "failed" | "cancelled";
  provider_call_id: string | null;
  started_at: string | null;
  ended_at: string;
  duration_seconds: number | null;
  failure_reason: string | null;
  recording_url: string | null;
  responses: { question_key: string; answer_text: string | null }[];
  transcript: { language_code: string; text: string; confidence: number } | null;
  assessment: {
    extraction: CheckInExtraction;
    priority: Priority;
    escalate_to_human: boolean;
    reasons: string[];
    engine_version: string;
  } | null;
  alerts: { alert_type: AlertType; priority: Priority }[];
}

/** Database access for the call engine (service role). */
export interface CallRepository {
  enqueueDueCalls(now: Date, ignoreSchedule: boolean): Promise<number>;
  claimDueCalls(now: Date, limit: number): Promise<string[]>;
  loadJob(callId: string): Promise<CallJob>;
  recordResult(result: CallResult): Promise<void>;
}

export interface LiveCall {
  callId: string;
  status: string;
  scriptState: ScriptState | null;
  startedAt: string | null;
}

/** Extra storage needed when a provider drives the call through webhooks. */
export interface LiveCallRepository extends CallRepository {
  markDialing(callId: string, providerCallId: string, provider?: string): Promise<void>;
  findLiveCall(sessionId: string, clientRequestId: string | null, provider?: string): Promise<LiveCall | null>;
  saveScriptState(callId: string, state: ScriptState, startedAt?: Date): Promise<void>;
}
