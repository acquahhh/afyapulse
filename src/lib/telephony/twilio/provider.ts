import type { CallWebhookEvent, PlaceCallRequest, PlaceCallResult, TelephonyProvider } from "../types";
import { parseTwilioCallback, twilioUnansweredStatus } from "./callback";
import type { TwilioClient } from "./client";

/**
 * Twilio behind the shared TelephonyProvider interface (for testing; Africa's Talking is the
 * pilot provider). Unlike Africa's Talking, Twilio is told the webhook URL with every call.
 */
export class TwilioTelephonyProvider implements TelephonyProvider {
  readonly name = "twilio";

  constructor(private readonly client: Pick<TwilioClient, "placeCall">) {}

  async placeCall(req: PlaceCallRequest): Promise<PlaceCallResult> {
    const sep = req.webhookUrl.includes("?") ? "&" : "?";
    const callParam = `callId=${encodeURIComponent(req.callId)}`;
    const out = await this.client.placeCall(
      req.toPhone,
      `${req.webhookUrl}${sep}${callParam}`,
      `${req.webhookUrl}${sep}event=status&${callParam}`,
    );
    return out.ok ? { providerCallId: out.callSid, status: "queued" } : { providerCallId: "", status: "failed", error: out.reason };
  }

  async hangUp(): Promise<void> {
    // The call ends when our TwiML has nothing more to say (<Hangup/>).
  }

  async parseWebhook(_headers: Record<string, string>, body: unknown): Promise<CallWebhookEvent> {
    const { form, query } = (body ?? {}) as { form: Record<string, string>; query: string };
    const cb = parseTwilioCallback(form ?? {}, new URLSearchParams(query ?? ""));
    if (!cb) throw new Error("invalid Twilio voice callback");
    const type = cb.active ? "answered" : cb.hangupCause === "completed" ? "completed" : twilioUnansweredStatus(cb.hangupCause);
    return {
      eventId: [cb.sessionId, type, form.Digits ?? "", form.RecordingUrl ?? ""].join(":"),
      providerCallId: cb.sessionId,
      callId: cb.clientRequestId ?? "",
      type,
      occurredAt: new Date().toISOString(),
      ...(cb.durationSeconds !== null ? { durationSeconds: cb.durationSeconds } : {}),
    };
  }
}
