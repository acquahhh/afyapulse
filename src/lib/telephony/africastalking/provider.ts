import type {
  CallEventType,
  CallWebhookEvent,
  PlaceCallRequest,
  PlaceCallResult,
  TelephonyProvider,
} from "../types";
import { parseVoiceCallback, statusForUnansweredCall } from "./callback";
import type { AfricasTalkingClient } from "./client";

/**
 * Africa's Talking behind the shared TelephonyProvider interface, so the scheduler
 * does not depend on one vendor. Another vendor (for example Twilio) plugs in the same way.
 *
 * Note: the voice webhook route still talks to Africa's Talking directly, because it has
 * to answer with Africa's Talking voice XML while the call is running.
 */
export class AfricasTalkingTelephonyProvider implements TelephonyProvider {
  readonly name = "africastalking";

  constructor(private readonly client: Pick<AfricasTalkingClient, "placeCall">) {}

  async placeCall(req: PlaceCallRequest): Promise<PlaceCallResult> {
    // Africa's Talking calls the callback URL set for the voice number in its dashboard,
    // so req.webhookUrl is not sent; it must match that dashboard setting.
    const out = await this.client.placeCall(req.toPhone, req.callId);
    return out.ok
      ? { providerCallId: out.sessionId, status: "queued" }
      : { providerCallId: "", status: "failed", error: out.reason };
  }

  async hangUp(): Promise<void> {
    // Nothing to do: Africa's Talking ends the call when our voice XML has nothing more to say.
  }

  async parseWebhook(_headers: Record<string, string>, body: unknown): Promise<CallWebhookEvent> {
    const form = (body ?? {}) as Record<string, string>;
    const cb = parseVoiceCallback(form);
    if (!cb) throw new Error("invalid Africa's Talking voice callback");
    const type: CallEventType = cb.active
      ? "answered"
      : cb.durationSeconds
        ? "completed"
        : statusForUnansweredCall(cb.hangupCause);
    return {
      // Africa's Talking sends no event id, so build one from what makes each callback different.
      eventId: [cb.sessionId, type, form.dtmfDigits ?? "", form.recordingUrl ?? ""].join(":"),
      providerCallId: cb.sessionId,
      callId: cb.clientRequestId ?? "",
      type,
      occurredAt: new Date().toISOString(),
      ...(cb.durationSeconds !== null ? { durationSeconds: cb.durationSeconds } : {}),
    };
  }
}
