import type { VoiceCallback } from "../africastalking/callback";

/**
 * Turn a Twilio webhook into the same shape the call handler uses for Africa's Talking.
 * - TwiML requests (call answered, <Gather>/<Record> results, <Redirect>): active
 * - the status callback (our URL with event=status): the call has ended
 */
export function parseTwilioCallback(form: Record<string, string>, query: URLSearchParams): VoiceCallback | null {
  const callSid = form.CallSid;
  if (!callSid || !/^CA[0-9a-f]{32}$/i.test(callSid)) return null;
  const ended = query.get("event") === "status";
  const duration = Number(form.CallDuration);
  return {
    sessionId: callSid,
    active: !ended,
    digits: form.Digits?.replace(/[^0-9*]/g, "") || null,
    recordingUrl: !ended && form.RecordingUrl?.startsWith("https://") ? form.RecordingUrl : null,
    durationSeconds: ended && Number.isFinite(duration) ? duration : null,
    hangupCause: ended ? (form.CallStatus ?? null) : null,
    clientRequestId: query.get("callId"),
  };
}

/** Twilio's final CallStatus for an unanswered call -> our call status (decides retries). */
export function twilioUnansweredStatus(callStatus: string | null): "no_answer" | "busy" | "failed" {
  switch (callStatus) {
    case "busy":
      return "busy";
    case "no-answer":
    case "canceled":
    case "completed":
      return "no_answer";
    default:
      return "failed";
  }
}
