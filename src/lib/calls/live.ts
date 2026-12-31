import type { VoiceAnswerExtractor } from "@/lib/ai/types";
import { statusForUnansweredCall, type VoiceCallback } from "@/lib/telephony/africastalking/callback";
import { buildVoiceResponse, type Prompt, type VoiceAction } from "@/lib/telephony/africastalking/xml";
import { twilioUnansweredStatus } from "@/lib/telephony/twilio/callback";
import { buildTwiml } from "@/lib/telephony/twilio/twiml";
import type { TelephonyProvider } from "@/lib/telephony/types";
import { buildCallResult, scriptContextFor } from "./engine";
import { advanceScript, buildScript, currentAction, startScript, type PatientInput, type ScriptAction } from "./script";
import { transcribeRecordedAnswers, type SpeechToText } from "./transcribe";
import type { CallJob, CallResult, LiveCallRepository } from "./types";

/** Languages the phone providers can read aloud with text-to-speech. Others need recorded audio. */
const TTS_LANGUAGES = new Set(["en"]);

export interface LiveConfig {
  /** Public https base URL of this app, e.g. https://afyapulse.example.org */
  publicBaseUrl: string;
  /** Africa's Talking only: secret token in the callback URL (Twilio signs its webhooks instead). */
  callbackToken: string;
}

/** What differs between phone providers while a call is running: the XML they read and our webhook URL. */
export interface VoiceDialect {
  provider: "africastalking" | "twilio";
  render(actions: VoiceAction[]): string;
  url(config: LiveConfig, callId: string, step: number, extra?: string): string;
  unansweredStatus(cause: string | null): "no_answer" | "busy" | "failed";
}

export const AFRICAS_TALKING: VoiceDialect = {
  provider: "africastalking",
  render: buildVoiceResponse,
  url: (config, _callId, step, extra = "") =>
    `${config.publicBaseUrl}/api/voice/africastalking?token=${encodeURIComponent(config.callbackToken)}&step=${step}${extra}`,
  unansweredStatus: statusForUnansweredCall,
};

export const TWILIO: VoiceDialect = {
  provider: "twilio",
  render: buildTwiml,
  url: (config, callId, step, extra = "") =>
    `${config.publicBaseUrl}/api/voice/twilio?step=${step}&callId=${encodeURIComponent(callId)}${extra}`,
  unansweredStatus: twilioUnansweredStatus,
};

export function dialectFor(provider: string): VoiceDialect {
  return provider === "twilio" ? TWILIO : AFRICAS_TALKING;
}

/** Prompts in this call that can't be spoken: no recording and no text-to-speech for the language. */
export function missingAudio(job: CallJob): string[] {
  if (TTS_LANGUAGES.has(job.languageCode)) return [];
  return job.templates.filter((t) => !t.audioUrl).map((t) => t.key);
}

function emptyResult(callId: string, status: CallResult["status"], reason: string, now: Date): CallResult {
  return {
    call_id: callId, status, provider_call_id: null, started_at: null, ended_at: now.toISOString(),
    duration_seconds: null, failure_reason: reason.slice(0, 500), recording_url: null,
    responses: [], transcript: null, assessment: null, alerts: [],
  };
}

export interface LiveRunSummary {
  enqueued: number;
  calls: { callId: string; status: string; error?: string }[];
}

/** Scheduler entry point in live mode: create due calls and ask the telephony provider to dial them. */
export async function startLiveCalls(
  repo: LiveCallRepository,
  telephony: TelephonyProvider,
  opts: { now: () => Date; webhookUrl: string; limit?: number },
): Promise<LiveRunSummary> {
  const now = opts.now();
  const enqueued = await repo.enqueueDueCalls(now, false);
  const ids = await repo.claimDueCalls(now, opts.limit ?? 20);
  const summary: LiveRunSummary = { enqueued, calls: [] };

  for (const callId of ids) {
    try {
      const job = await repo.loadJob(callId);
      const missing = missingAudio(job);
      if (missing.length) {
        // Don't call: the patient would hear nothing. A person must know the patient wasn't called.
        await repo.recordResult({
          ...emptyResult(callId, "cancelled", `missing_audio: ${missing.join(",")}`, opts.now()),
          alerts: [{ alert_type: "manual_review", priority: "follow_up" }],
        });
        summary.calls.push({ callId, status: "cancelled", error: `No recording for: ${missing.join(", ")}` });
        continue;
      }
      const placed = await telephony.placeCall({
        callId,
        toPhone: job.phone,
        languageCode: job.languageCode,
        webhookUrl: opts.webhookUrl,
      });
      if (placed.status !== "queued" || !placed.providerCallId) {
        const reason = placed.error ?? "call was not queued";
        await repo.recordResult(emptyResult(callId, "failed", reason, opts.now()));
        summary.calls.push({ callId, status: "failed", error: reason });
        continue;
      }
      await repo.markDialing(callId, placed.providerCallId, telephony.name);
      summary.calls.push({ callId, status: "ringing" });
    } catch (e) {
      const reason = e instanceof Error ? e.message : String(e);
      await repo.recordResult(emptyResult(callId, "failed", reason, opts.now()));
      summary.calls.push({ callId, status: "failed", error: reason });
    }
  }
  return summary;
}

function promptFor(action: ScriptAction): Prompt {
  return action.audioUrl ? { play: action.audioUrl } : { say: action.text };
}

/** Turn a script action into the provider's XML. `step` lets us spot repeated or stale webhooks. */
export function actionToXml(
  action: ScriptAction,
  step: number,
  config: LiveConfig,
  dialect: VoiceDialect = AFRICAS_TALKING,
  callId = "",
): string {
  const url = (extra = "") => dialect.url(config, callId, step, extra);
  const prompt = promptFor(action);
  const actions: VoiceAction[] =
    action.type === "ask_dtmf"
      ? [
          { type: "getDigits", prompt, callbackUrl: url(), numDigits: 1, timeoutSeconds: 15 },
          // No key pressed: come back to us so the script can repeat or move on.
          { type: "redirect", url: url("&timeout=1") },
        ]
      : action.type === "record"
        ? [
            { type: "record", prompt, callbackUrl: url(), maxLengthSeconds: 60, timeoutSeconds: 10 },
            { type: "redirect", url: url("&timeout=1") },
          ]
        : [{ type: "speak", prompt }];
  return dialect.render(actions);
}

/**
 * Handle one voice webhook (Africa's Talking or Twilio). Returns the XML to send back.
 * - while the call is active: advance the script with the patient's input and return the next prompt
 * - when the call has ended: turn recorded answers into text (when speech-to-text is set up),
 *   then build and save the result (or mark it unanswered so it is retried)
 */
export async function handleVoiceCallback(
  repo: LiveCallRepository,
  extractor: VoiceAnswerExtractor,
  cb: VoiceCallback,
  query: { step: string | null },
  config: LiveConfig,
  now: () => Date,
  stt: SpeechToText | null = null,
  dialect: VoiceDialect = AFRICAS_TALKING,
): Promise<string> {
  const EMPTY = dialect.render([]);
  const call = await repo.findLiveCall(cb.sessionId, cb.clientRequestId, dialect.provider);
  // Not a call we placed, or already finished: say nothing.
  if (!call || ["completed", "no_answer", "busy", "failed", "cancelled"].includes(call.status)) return EMPTY;

  const job = await repo.loadJob(call.callId);
  const ctx = scriptContextFor(job);
  const steps = buildScript(job.templates, ctx);

  if (cb.active) {
    if (!call.scriptState) {
      const { state, action } = startScript(steps, ctx);
      await repo.saveScriptState(call.callId, state, now());
      return actionToXml(action, state.stepIndex, config, dialect, call.callId);
    }
    let state = call.scriptState;
    if (state.finished) return EMPTY;

    // A repeated or out-of-date webhook: repeat the current question, don't advance.
    if (query.step !== String(state.stepIndex)) {
      return actionToXml(currentAction(steps, state), state.stepIndex, config, dialect, call.callId);
    }

    const input: PatientInput = cb.digits
      ? { digit: cb.digits.slice(0, 1) }
      : cb.recordingUrl
        ? { transcript: "", recordingUrl: cb.recordingUrl }
        : { timeout: true };
    const next = advanceScript(steps, state, input, ctx);
    state = next.state;
    await repo.saveScriptState(call.callId, state);
    return actionToXml(next.action, state.stepIndex, config, dialect, call.callId);
  }

  // The call has ended.
  const endedAt = now();
  if (!call.scriptState) {
    await repo.recordResult({
      ...emptyResult(call.callId, dialect.unansweredStatus(cb.hangupCause), cb.hangupCause ?? "not answered", endedAt),
      provider_call_id: cb.sessionId,
    });
    return EMPTY;
  }

  // Speech-to-text runs here, after the call, so the patient never waits for it.
  const state = await transcribeRecordedAnswers(call.scriptState, job.languageCode, stt);
  const startedAt = call.startedAt ? new Date(call.startedAt) : endedAt;
  const result = await buildCallResult(job, state, {
    providerCallId: cb.sessionId,
    startedAt,
    endedAt,
    recordingUrl: null,
  }, extractor);
  if (cb.durationSeconds !== null) result.duration_seconds = cb.durationSeconds;
  if (!state.finished && !state.declined) {
    // The patient hung up part-way: someone should follow up on the unanswered questions.
    result.failure_reason = "hung_up_early";
    if (!result.alerts.some((a) => a.alert_type === "manual_review")) {
      result.alerts.push({ alert_type: "manual_review", priority: result.assessment?.priority === "routine" || !result.assessment ? "follow_up" : result.assessment.priority });
    }
  }
  await repo.recordResult(result);
  return EMPTY;
}
