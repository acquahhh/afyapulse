import { voiceFactsSchema, type VoiceAnswerExtractor, type VoiceFacts } from "@/lib/ai/types";
import { assessRisk, ENGINE_VERSION } from "@/lib/risk/engine";
import { parseExtraction } from "@/lib/risk/schema";
import { buildExtraction } from "./extraction";
import { advanceScript, buildScript, startScript, type ScriptContext, type ScriptState } from "./script";
import type { CallDialer, CallJob, CallRepository, CallResult } from "./types";

export interface EngineDeps {
  dialer: CallDialer;
  extractor: VoiceAnswerExtractor;
  now: () => Date;
}

/** Safety limit on script steps (the real script has about 10). */
const MAX_STEPS = 40;

export function formatAppointmentDate(iso: string, languageCode: string, timeZone: string): string {
  const locale = languageCode === "rw" ? "rw-RW" : "en-GB";
  try {
    return new Intl.DateTimeFormat(locale, { dateStyle: "long", timeZone }).format(new Date(iso));
  } catch {
    return new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeZone }).format(new Date(iso));
  }
}

/** Run one check-in call end to end and return what should be saved. Never throws for call problems. */
export async function runCall(job: CallJob, deps: EngineDeps): Promise<CallResult> {
  const startedAt = deps.now();
  const outcome = await deps.dialer.dial(job, { record: job.recordingConsent });
  if (!outcome.answered) {
    return {
      call_id: job.callId,
      recording_url: null,
      responses: [],
      transcript: null,
      assessment: null,
      alerts: [],
      status: outcome.status,
      provider_call_id: outcome.providerCallId,
      started_at: null,
      ended_at: deps.now().toISOString(),
      duration_seconds: null,
      failure_reason: outcome.reason,
    };
  }

  const { session } = outcome;
  const ctx = scriptContextFor(job);
  const steps = buildScript(job.templates, ctx);
  let { state, action } = startScript(steps, ctx);

  for (let i = 0; !state.finished; i++) {
    if (i >= MAX_STEPS) throw new Error("Call script did not finish");
    const input = await session.respond(action);
    ({ state, action } = advanceScript(steps, state, input, ctx));
  }
  await session.respond(action); // closing words
  const { recordingUrl } = await session.end();

  return buildCallResult(job, state, {
    providerCallId: session.providerCallId,
    startedAt,
    endedAt: deps.now(),
    recordingUrl,
  }, deps.extractor);
}

/** The script context for a patient's call. */
export function scriptContextFor(job: CallJob): ScriptContext {
  return {
    hospitalName: job.hospitalName,
    appointmentDate: job.nextAppointmentAt ? formatAppointmentDate(job.nextAppointmentAt, job.languageCode, job.timezone) : null,
    canRecord: job.recordingConsent,
  };
}

/**
 * Turn the answers of a finished (answered) call into what is saved: responses,
 * transcript, risk assessment and alerts. Shared by mock calls and live webhooks.
 */
export async function buildCallResult(
  job: CallJob,
  state: ScriptState,
  meta: { providerCallId: string | null; startedAt: Date; endedAt: Date; recordingUrl: string | null },
  extractor: VoiceAnswerExtractor,
): Promise<CallResult> {
  const responses = Object.entries(state.answers).map(([question_key, a]) => ({
    question_key,
    answer_text: a.kind === "dtmf" ? a.value : a.kind === "voice" ? a.transcript || null : null,
  }));
  const wellbeing = state.answers.wellbeing;
  const transcriptText = wellbeing?.kind === "voice" ? wellbeing.transcript : "";
  const answerRecording = wellbeing?.kind === "voice" ? (wellbeing.recordingUrl ?? null) : null;
  const transcriptConfidence = wellbeing?.kind === "voice" ? (wellbeing.confidence ?? 1) : 1;

  const common = {
    call_id: job.callId,
    status: "completed" as const,
    provider_call_id: meta.providerCallId,
    started_at: meta.startedAt.toISOString(),
    ended_at: meta.endedAt.toISOString(),
    duration_seconds: Math.max(0, Math.round((meta.endedAt.getTime() - meta.startedAt.getTime()) / 1000)),
    recording_url: meta.recordingUrl ?? answerRecording,
    responses,
    transcript: transcriptText ? { language_code: job.languageCode, text: transcriptText, confidence: transcriptConfidence } : null,
    assessment: null,
    alerts: [] as CallResult["alerts"],
  };

  if (state.declined) {
    // Patient ended the call: no assessment, but a person should know.
    return { ...common, failure_reason: "patient_declined", alerts: [{ alert_type: "manual_review", priority: "follow_up" }] };
  }

  // Open answer -> LLM facts (validated). A failure here never blocks escalation.
  let voiceFacts: VoiceFacts | null = null;
  if (transcriptText) {
    try {
      const parsed = voiceFactsSchema.safeParse(
        await extractor.extract({ transcript: transcriptText, languageCode: job.languageCode }),
      );
      if (parsed.success) voiceFacts = parsed.data;
    } catch {
      voiceFacts = null;
    }
  }

  const extraction = parseExtraction(
    buildExtraction({
      conditions: job.conditions,
      answers: state.answers,
      hasUpcomingAppointment: job.nextAppointmentAt !== null,
      voiceFacts,
    }),
  );

  if (!extraction.ok) {
    return { ...common, failure_reason: `extraction_invalid: ${extraction.error}`.slice(0, 500), alerts: [{ alert_type: "manual_review", priority: "urgent" }] };
  }

  const risk = assessRisk(extraction.data);
  const alerts: CallResult["alerts"] = risk.alertTypes.map((alert_type) => ({ alert_type, priority: risk.priority }));
  const reviewPriority = risk.priority === "routine" ? "follow_up" : risk.priority;
  // A spoken answer the AI could not read, or a recording nobody has transcribed yet:
  // a person must listen to it.
  if ((transcriptText && !voiceFacts) || (answerRecording && !transcriptText)) {
    alerts.push({ alert_type: "manual_review", priority: reviewPriority });
  }

  return {
    ...common,
    failure_reason: null,
    assessment: {
      extraction: extraction.data,
      priority: risk.priority,
      escalate_to_human: risk.escalateToHuman,
      reasons: answerRecording && !transcriptText ? [...risk.reasons, "Listen to the patient's recorded answer"] : risk.reasons,
      engine_version: ENGINE_VERSION,
    },
    alerts,
  };
}

export interface RunSummary {
  enqueued: number;
  calls: { callId: string; status: CallResult["status"]; priority: string | null; alerts: string[]; error?: string }[];
}

/** Scheduler entry point: create due calls, claim them, run each one, save results. */
export async function runDueCalls(
  repo: CallRepository,
  deps: EngineDeps,
  opts: { ignoreSchedule?: boolean; limit?: number } = {},
): Promise<RunSummary> {
  const now = deps.now();
  const enqueued = await repo.enqueueDueCalls(now, opts.ignoreSchedule ?? false);
  const ids = await repo.claimDueCalls(now, opts.limit ?? 50);
  const summary: RunSummary = { enqueued, calls: [] };

  for (const callId of ids) {
    let result: CallResult;
    let error: string | undefined;
    try {
      result = await runCall(await repo.loadJob(callId), deps);
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
      result = {
        call_id: callId, status: "failed", provider_call_id: null, started_at: null,
        ended_at: deps.now().toISOString(), duration_seconds: null, failure_reason: error.slice(0, 500),
        recording_url: null, responses: [], transcript: null, assessment: null, alerts: [],
      };
    }
    await repo.recordResult(result);
    summary.calls.push({
      callId, status: result.status, priority: result.assessment?.priority ?? null,
      alerts: result.alerts.map((a) => a.alert_type), ...(error ? { error } : {}),
    });
  }
  return summary;
}
