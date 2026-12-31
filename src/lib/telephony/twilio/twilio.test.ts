import { describe, expect, it, vi } from "vitest";
import { parseTwilioCallback, twilioUnansweredStatus } from "./callback";
import { TwilioClient } from "./client";
import { TwilioTelephonyProvider } from "./provider";
import { isValidTwilioRequest, twilioSignature } from "./signature";
import { buildTwiml } from "./twiml";

const SID = "CA" + "0123456789abcdef".repeat(2);

describe("Twilio signature", () => {
  // Worked example from Twilio's security documentation (same value as their npm package).
  const url = "https://mycompany.com/myapp.php?foo=1&bar=2";
  const params = { CallSid: "CA1234567890ABCDE", Caller: "+14158675309", Digits: "1234", From: "+14158675309", To: "+18005551212" };

  it("matches Twilio's documented example", () => {
    expect(twilioSignature("12345", url, params)).toBe("RSOYDt4T1cUTdK1PDd93/VVr8B8=");
  });

  it("accepts a valid request, with or without the default port, and rejects tampering", () => {
    expect(isValidTwilioRequest("12345", "RSOYDt4T1cUTdK1PDd93/VVr8B8=", url, params)).toBe(true);
    const portSigned = twilioSignature("12345", "https://mycompany.com:443/myapp.php?foo=1&bar=2", params);
    expect(isValidTwilioRequest("12345", portSigned, url, params)).toBe(true);
    expect(isValidTwilioRequest("12345", "RSOYDt4T1cUTdK1PDd93/VVr8B8=", url, { ...params, Digits: "1" })).toBe(false);
    expect(isValidTwilioRequest("wrong", "RSOYDt4T1cUTdK1PDd93/VVr8B8=", url, params)).toBe(false);
    expect(isValidTwilioRequest("12345", null, url, params)).toBe(false);
  });
});

describe("TwiML", () => {
  it("renders a keypad question with a fallback redirect, escaping URLs", () => {
    const xml = buildTwiml([
      { type: "getDigits", prompt: { say: "Press 1 & 2" }, callbackUrl: "https://x/cb?step=1&callId=c", numDigits: 1, timeoutSeconds: 15 },
      { type: "redirect", url: "https://x/cb?step=1&callId=c&timeout=1" },
    ]);
    expect(xml).toBe(
      '<?xml version="1.0" encoding="UTF-8"?><Response>' +
        '<Gather input="dtmf" numDigits="1" timeout="15" finishOnKey="#" action="https://x/cb?step=1&amp;callId=c" method="POST"><Say>Press 1 &amp; 2</Say></Gather>' +
        '<Redirect method="POST">https://x/cb?step=1&amp;callId=c&amp;timeout=1</Redirect></Response>',
    );
  });

  it("plays the prompt before recording, and hangs up after the closing words", () => {
    expect(buildTwiml([{ type: "record", prompt: { play: "https://cdn/q.mp3" }, callbackUrl: "https://x/r", maxLengthSeconds: 60, timeoutSeconds: 10 }]))
      .toContain('<Play>https://cdn/q.mp3</Play><Record action="https://x/r" method="POST" maxLength="60"');
    expect(buildTwiml([{ type: "speak", prompt: { say: "Thank you" } }])).toContain("<Say>Thank you</Say><Hangup/>");
  });
});

describe("Twilio callbacks", () => {
  it("reads answers while the call runs and the final status when it ends", () => {
    expect(parseTwilioCallback({ CallSid: SID, Digits: "2" }, new URLSearchParams("step=1&callId=c1"))).toMatchObject({
      sessionId: SID, active: true, digits: "2", clientRequestId: "c1",
    });
    expect(parseTwilioCallback({ CallSid: SID, RecordingUrl: "https://api.twilio.com/rec/RE1" }, new URLSearchParams("step=6")))
      .toMatchObject({ active: true, recordingUrl: "https://api.twilio.com/rec/RE1" });
    expect(parseTwilioCallback({ CallSid: SID, CallStatus: "completed", CallDuration: "73" }, new URLSearchParams("event=status")))
      .toMatchObject({ active: false, durationSeconds: 73, hangupCause: "completed" });
    expect(parseTwilioCallback({ CallSid: "not-a-sid" }, new URLSearchParams())).toBeNull();
  });

  it("maps unanswered calls so the scheduler retries", () => {
    expect(twilioUnansweredStatus("no-answer")).toBe("no_answer");
    expect(twilioUnansweredStatus("busy")).toBe("busy");
    expect(twilioUnansweredStatus("failed")).toBe("failed");
  });
});

describe("Twilio client and provider", () => {
  it("places a call with the TwiML and status URLs", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({ ok: true, status: 201, text: async () => JSON.stringify({ sid: SID, status: "queued" }) });
    const client = new TwilioClient({ accountSid: "AC123", authToken: "tok", fromNumber: "+15005550006" }, fetchImpl);
    const out = await new TwilioTelephonyProvider(client).placeCall({
      callId: "call-1", toPhone: "+250788100001", languageCode: "en", webhookUrl: "https://app.example/api/voice/twilio",
    });
    expect(out).toEqual({ providerCallId: SID, status: "queued" });
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).toBe("https://api.twilio.com/2010-04-01/Accounts/AC123/Calls.json");
    expect(init.headers.Authorization).toBe(`Basic ${Buffer.from("AC123:tok").toString("base64")}`);
    expect(Object.fromEntries(new URLSearchParams(init.body))).toMatchObject({
      To: "+250788100001",
      From: "+15005550006",
      Url: "https://app.example/api/voice/twilio?callId=call-1",
      StatusCallback: "https://app.example/api/voice/twilio?event=status&callId=call-1",
      Method: "POST",
    });
  });

  it("reports Twilio errors without throwing", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: false, status: 400, text: async () => JSON.stringify({ code: 21219, message: "The number is unverified." }),
    });
    const out = await new TwilioClient({ accountSid: "AC1", authToken: "t", fromNumber: "+1" }, fetchImpl).placeCall("+250", "u", "s");
    expect(out).toEqual({ ok: false, reason: "Twilio 21219: The number is unverified." });
  });
});
