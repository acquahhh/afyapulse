import { createClient } from "@supabase/supabase-js";
import { expect, test, type APIRequestContext } from "@playwright/test";
import { twilioSignature } from "../src/lib/telephony/twilio/signature";

/** Simulates Twilio: signed webhooks for a call to Peter (English, recording consent). */
const CALL_SID = "CA" + "e2e0".repeat(8);
const PETER = "d0000000-0000-0000-0000-000000000003";

function admin() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
}

async function post(request: APIRequestContext, form: Record<string, string>, query: string, sign = true) {
  const path = `/api/voice/twilio?${query}`;
  const signature = twilioSignature(process.env.TWILIO_AUTH_TOKEN!, `${process.env.PUBLIC_BASE_URL}${path}`, form);
  const res = await request.post(path, { form, headers: sign ? { "X-Twilio-Signature": signature } : {} });
  return { status: res.status(), xml: await res.text() };
}

test.describe.serial("live call via Twilio webhooks (simulated)", () => {
  let callId = "";

  test("refuses unsigned or forged requests", async ({ request }) => {
    expect((await post(request, { CallSid: CALL_SID }, "callId=x", false)).status).toBe(401);
    const forged = await request.post("/api/voice/twilio?callId=x", {
      form: { CallSid: CALL_SID }, headers: { "X-Twilio-Signature": "bm90LWEtcmVhbC1zaWduYXR1cmU=" },
    });
    expect(forged.status()).toBe(401);
  });

  test("runs a whole call with TwiML and saves the result", async ({ request }) => {
    const db = admin();
    const { data, error } = await db.from("calls").insert({
      patient_id: PETER, cycle_key: "2026-W02", attempt_number: 1, status: "ringing", language_code: "en",
      scheduled_for: new Date().toISOString(), provider: "twilio", provider_call_id: CALL_SID,
    }).select("id").single();
    expect(error).toBeNull();
    callId = data!.id;

    let { xml } = await post(request, { CallSid: CALL_SID, CallStatus: "in-progress" }, `callId=${callId}`);
    expect(xml).toContain("<Gather");
    const answers: [RegExp, string][] = [
      [/every day\?/, "1"], [/enough medicine/, "3"], [/hard to get your medicine/, "1"],
      [/able to come\?/, "1"], [/call you back/, "2"], [/to continue/, "1"],
    ];
    for (let i = 0; i < 12 && !xml.includes("<Hangup/>"); i++) {
      const step = xml.match(/step=(\d+)/)?.[1] ?? "";
      const q = `step=${step}&callId=${callId}`;
      ({ xml } = xml.includes("<Record")
        ? await post(request, { CallSid: CALL_SID, RecordingUrl: "https://api.twilio.com/rec/RE1" }, q)
        : await post(request, { CallSid: CALL_SID, Digits: answers.find(([re]) => re.test(xml))?.[1] ?? "1" }, q));
    }
    expect(xml).toContain("<Hangup/>");

    await post(request, { CallSid: CALL_SID, CallStatus: "completed", CallDuration: "95" }, `event=status&callId=${callId}`);
    const { data: call } = await db.from("calls").select("status, duration_seconds, alerts(alert_type)").eq("id", callId).single();
    expect(call?.status).toBe("completed");
    expect(call?.duration_seconds).toBe(95);
    expect((call?.alerts as { alert_type: string }[]).map((a) => a.alert_type)).toContain("medication_access_issue");
  });
});
