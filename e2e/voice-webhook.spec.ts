import { createClient } from "@supabase/supabase-js";
import { expect, test, type APIRequestContext } from "@playwright/test";

/**
 * Simulates Africa's Talking: a call to Peter (English, recording consent) is marked as
 * ringing, then the webhook receives the same kind of POSTs Africa's Talking sends.
 */
const SESSION = "ATVId_e2e_simulated";
const PETER = "d0000000-0000-0000-0000-000000000003";

function admin() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false },
  });
}

async function post(request: APIRequestContext, form: Record<string, string>, query: string) {
  const res = await request.post(`/api/voice/africastalking?${query}`, { form });
  return { status: res.status(), xml: await res.text() };
}

test.describe.serial("live call via Africa's Talking webhooks (simulated)", () => {
  const token = () => `token=${encodeURIComponent(process.env.AT_CALLBACK_TOKEN!)}`;

  test("rejects callbacks without the secret token", async ({ request }) => {
    expect((await post(request, { sessionId: SESSION, isActive: "1" }, "token=wrong")).status).toBe(401);
  });

  test("runs a whole call through the webhook and saves the result", async ({ request }) => {
    const db = admin();
    const { error } = await db.from("calls").insert({
      patient_id: PETER, cycle_key: "2026-W01", attempt_number: 1, status: "ringing", language_code: "en",
      scheduled_for: new Date().toISOString(), provider: "africastalking", provider_call_id: SESSION,
    });
    expect(error).toBeNull();

    let { xml } = await post(request, { sessionId: SESSION, isActive: "1", direction: "Outbound" }, token());
    expect(xml).toContain("<GetDigits");
    expect(xml).toContain("Kigali Central Hospital");

    // Peter: took medicine, has run out because of cost, will attend, records an answer, wants a callback.
    const answers: [RegExp, string][] = [
      [/every day\?/, "1"], [/enough medicine/, "3"], [/hard to get your medicine/, "1"],
      [/able to come\?/, "1"], [/call you back/, "1"], [/to continue/, "1"],
    ];
    for (let i = 0; i < 12 && !xml.includes("Thank you"); i++) {
      const step = xml.match(/step=(\d+)/)?.[1] ?? "";
      if (xml.includes("<Record")) {
        ({ xml } = await post(request, { sessionId: SESSION, isActive: "1", recordingUrl: "https://rec.example/peter.mp3" }, `${token()}&step=${step}`));
      } else {
        const digit = answers.find(([re]) => re.test(xml))?.[1] ?? "1";
        ({ xml } = await post(request, { sessionId: SESSION, isActive: "1", dtmfDigits: digit }, `${token()}&step=${step}`));
      }
    }
    expect(xml).toContain("Thank you");

    await post(request, { sessionId: SESSION, isActive: "0", durationInSeconds: "88", hangupCause: "NORMAL_CLEARING" }, token());

    const { data: call } = await db
      .from("calls")
      .select("status, duration_seconds, recording_url, alerts(alert_type, priority, assigned_to)")
      .eq("provider_call_id", SESSION)
      .single();
    expect(call?.status).toBe("completed");
    expect(call?.duration_seconds).toBe(88);
    expect(call?.recording_url).toBe("https://rec.example/peter.mp3");
    const types = (call?.alerts as { alert_type: string }[]).map((a) => a.alert_type);
    expect(types).toEqual(expect.arrayContaining(["medication_access_issue", "callback_requested", "manual_review"]));

    // A late duplicate "call ended" webhook changes nothing.
    await post(request, { sessionId: SESSION, isActive: "0" }, token());
    const { count } = await db.from("alerts").select("*", { count: "exact", head: true }).eq("call_id", (await db.from("calls").select("id").eq("provider_call_id", SESSION).single()).data!.id);
    expect(count).toBe(types.length);
  });
});
