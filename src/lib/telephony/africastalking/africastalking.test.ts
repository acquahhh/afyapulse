import { describe, expect, it, vi } from "vitest";
import { parseVoiceCallback, statusForUnansweredCall } from "./callback";
import { AfricasTalkingClient } from "./client";
import { buildVoiceResponse, escapeXml } from "./xml";

describe("voice XML", () => {
  it("escapes text and URLs", () => {
    expect(escapeXml(`a & b <c> "d"`)).toBe("a &amp; b &lt;c&gt; &quot;d&quot;");
    const xml = buildVoiceResponse([
      { type: "getDigits", prompt: { say: "Press 1 & 2" }, callbackUrl: "https://x/cb?token=t&step=1", numDigits: 1, timeoutSeconds: 15 },
      { type: "redirect", url: "https://x/cb?token=t&step=1&timeout=1" },
    ]);
    expect(xml).toBe(
      '<?xml version="1.0" encoding="UTF-8"?><Response>' +
        '<GetDigits numDigits="1" timeout="15" finishOnKey="#" callbackUrl="https://x/cb?token=t&amp;step=1"><Say>Press 1 &amp; 2</Say></GetDigits>' +
        "<Redirect>https://x/cb?token=t&amp;step=1&amp;timeout=1</Redirect></Response>",
    );
  });

  it("plays recorded audio when given", () => {
    expect(buildVoiceResponse([{ type: "speak", prompt: { play: "https://cdn/x.mp3" } }])).toContain('<Play url="https://cdn/x.mp3"/>');
  });
});

describe("AfricasTalkingClient", () => {
  const config = { username: "sandbox", apiKey: "key", sandbox: true, fromNumber: "+254711000000" };

  it("posts the call request and returns the session id", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true, status: 201,
      text: async () => JSON.stringify({ entries: [{ phoneNumber: "+250788100001", status: "Queued", sessionId: "ATVId_1" }], errorMessage: "None" }),
    });
    const out = await new AfricasTalkingClient(config, fetchImpl).placeCall("+250788100001", "call-1");
    expect(out).toEqual({ ok: true, sessionId: "ATVId_1" });
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).toBe("https://voice.sandbox.africastalking.com/call");
    expect(init.headers.apikey).toBe("key");
    expect(Object.fromEntries(new URLSearchParams(init.body))).toEqual({
      username: "sandbox", from: "+254711000000", to: "+250788100001", clientRequestId: "call-1",
    });
  });

  it("reports failures without throwing", async () => {
    const bad = vi.fn().mockResolvedValue({ ok: true, status: 200, text: async () => JSON.stringify({ entries: [{ status: "InvalidPhoneNumber" }] }) });
    expect(await new AfricasTalkingClient(config, bad).placeCall("+1", "c")).toEqual({ ok: false, reason: "InvalidPhoneNumber" });
    const down = vi.fn().mockRejectedValue(new Error("ECONNRESET"));
    expect((await new AfricasTalkingClient(config, down).placeCall("+1", "c")).ok).toBe(false);
  });
});

describe("callback parsing", () => {
  it("reads the fields we use and ignores the rest", () => {
    expect(parseVoiceCallback({ sessionId: "s", isActive: "1", dtmfDigits: "2#", foo: "bar" })).toMatchObject({
      sessionId: "s", active: true, digits: "2",
    });
    expect(parseVoiceCallback({ sessionId: "s", isActive: "0", durationInSeconds: "42", hangupCause: "NORMAL_CLEARING" }))
      .toMatchObject({ active: false, durationSeconds: 42, hangupCause: "NORMAL_CLEARING" });
    expect(parseVoiceCallback({ isActive: "1" })).toBeNull();
    expect(parseVoiceCallback({ sessionId: "s", recordingUrl: "http://insecure" })?.recordingUrl).toBeNull();
  });

  it("maps unanswered hang-ups so the scheduler retries", () => {
    expect(statusForUnansweredCall("NO_ANSWER")).toBe("no_answer");
    expect(statusForUnansweredCall("USER_BUSY")).toBe("busy");
    expect(statusForUnansweredCall("UNALLOCATED_NUMBER")).toBe("failed");
  });
});
