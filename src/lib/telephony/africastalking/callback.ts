import { z } from "zod";

/**
 * The form Africa's Talking POSTs to our voice callback. Field names are parsed
 * leniently (unknown fields ignored, everything optional except sessionId) because
 * they could not be checked against the docs from the build environment.
 */
const callbackSchema = z.object({
  sessionId: z.string().min(1),
  isActive: z.string().optional(),
  dtmfDigits: z.string().optional(),
  recordingUrl: z.string().optional(),
  durationInSeconds: z.string().optional(),
  hangupCause: z.string().optional(),
  callSessionState: z.string().optional(),
  clientRequestId: z.string().optional(),
});

export interface VoiceCallback {
  sessionId: string;
  active: boolean;
  digits: string | null;
  recordingUrl: string | null;
  durationSeconds: number | null;
  hangupCause: string | null;
  clientRequestId: string | null;
}

export function parseVoiceCallback(form: Record<string, string>): VoiceCallback | null {
  const r = callbackSchema.safeParse(form);
  if (!r.success) return null;
  const d = r.data;
  const duration = d.durationInSeconds ? Number(d.durationInSeconds) : NaN;
  const digits = d.dtmfDigits?.replace(/[^0-9*]/g, "") || null;
  return {
    sessionId: d.sessionId,
    active: d.isActive === "1" || d.isActive?.toLowerCase() === "true",
    digits,
    recordingUrl: d.recordingUrl?.startsWith("https://") ? d.recordingUrl : null,
    durationSeconds: Number.isFinite(duration) ? duration : null,
    hangupCause: d.hangupCause ?? null,
    clientRequestId: d.clientRequestId ?? null,
  };
}

/** Map how an unanswered call ended to our call status (decides retries). */
export function statusForUnansweredCall(hangupCause: string | null): "no_answer" | "busy" | "failed" {
  const c = (hangupCause ?? "").toUpperCase();
  if (c.includes("BUSY") || c.includes("REJECTED")) return "busy";
  if (c.includes("NO_ANSWER") || c.includes("NO_USER_RESPONSE") || c.includes("ORIGINATOR_CANCEL") || c === "") return "no_answer";
  return "failed";
}
