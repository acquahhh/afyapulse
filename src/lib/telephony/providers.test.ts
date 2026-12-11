import { describe, expect, it, vi } from "vitest";
import { getSpeechToText, getTelephonyProvider } from "@/lib/calls/providers";
import { AfricasTalkingTelephonyProvider } from "./africastalking/provider";
import { HttpSpeechProvider } from "./http-speech";

const audio = { url: "https://rec.example/a.mp3", mimeType: "audio/mpeg", durationMs: 0 };

describe("AfricasTalkingTelephonyProvider", () => {
  it("turns a queued Africa's Talking call into a provider result", async () => {
    const client = { placeCall: vi.fn().mockResolvedValue({ ok: true, sessionId: "ATVId_1" }) };
    const provider = new AfricasTalkingTelephonyProvider(client);
    const out = await provider.placeCall({ callId: "c1", toPhone: "+250788100001", languageCode: "en", webhookUrl: "https://x/cb" });
    expect(client.placeCall).toHaveBeenCalledWith("+250788100001", "c1");
    expect(out).toEqual({ providerCallId: "ATVId_1", status: "queued" });
  });

  it("reports a refused call as failed with the reason", async () => {
    const provider = new AfricasTalkingTelephonyProvider({ placeCall: async () => ({ ok: false, reason: "InvalidPhoneNumber" }) });
    const out = await provider.placeCall({ callId: "c1", toPhone: "+1", languageCode: "en", webhookUrl: "https://x/cb" });
    expect(out).toEqual({ providerCallId: "", status: "failed", error: "InvalidPhoneNumber" });
  });

  it("reads callbacks into call events", async () => {
    const provider = new AfricasTalkingTelephonyProvider({ placeCall: async () => ({ ok: true, sessionId: "s" }) });
    const ended = await provider.parseWebhook({}, { sessionId: "s1", isActive: "0", durationInSeconds: "42", clientRequestId: "c1" });
    expect(ended).toMatchObject({ providerCallId: "s1", callId: "c1", type: "completed", durationSeconds: 42 });
    const missed = await provider.parseWebhook({}, { sessionId: "s2", isActive: "0", hangupCause: "NO_ANSWER" });
    expect(missed.type).toBe("no_answer");
    await expect(provider.parseWebhook({}, {})).rejects.toThrow();
  });
});

describe("getTelephonyProvider", () => {
  it("uses the mock in mock mode and Africa's Talking in live mode", () => {
    expect(getTelephonyProvider({ VOICE_PROVIDER_MODE: "mock" }).name).toBe("mock");
    const live = getTelephonyProvider({
      VOICE_PROVIDER_MODE: "live", AT_USERNAME: "u", AT_API_KEY: "k", AT_VOICE_NUMBER: "+250700000000",
    });
    expect(live.name).toBe("africastalking");
    expect(() => getTelephonyProvider({ VOICE_PROVIDER_MODE: "live" })).toThrow(/AT_USERNAME/);
  });
});

describe("getSpeechToText", () => {
  it("is off by default (free)", () => {
    expect(getSpeechToText({})).toBeNull();
    expect(getSpeechToText({ SPEECH_PROVIDER: "none" })).toBeNull();
  });

  it("reads the http settings, English only unless told otherwise", () => {
    const stt = getSpeechToText({ SPEECH_PROVIDER: "http", STT_URL: "https://stt.example/transcribe" });
    expect(stt?.provider.name).toBe("http");
    expect([...(stt?.languages ?? [])]).toEqual(["en"]);
    expect(stt?.minConfidence).toBe(0.6);
    const both = getSpeechToText({ SPEECH_PROVIDER: "http", STT_URL: "https://stt.example", STT_LANGUAGES: "en, rw", STT_MIN_CONFIDENCE: "0.8" });
    expect([...(both?.languages ?? [])]).toEqual(["en", "rw"]);
    expect(both?.minConfidence).toBe(0.8);
  });

  it("refuses unsafe or broken settings", () => {
    expect(() => getSpeechToText({ SPEECH_PROVIDER: "http" })).toThrow(/STT_URL/);
    expect(() => getSpeechToText({ SPEECH_PROVIDER: "http", STT_URL: "http://stt.example" })).toThrow(/https/);
    expect(() => getSpeechToText({ SPEECH_PROVIDER: "http", STT_URL: "https://s", STT_MIN_CONFIDENCE: "2" })).toThrow();
    expect(() => getSpeechToText({ SPEECH_PROVIDER: "google" })).toThrow(/Unknown/);
  });
});

describe("HttpSpeechProvider", () => {
  it("sends only the recording URL and language, with the token", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ text: " I feel fine ", confidence: 0.9 }) });
    const t = await new HttpSpeechProvider({ url: "https://stt.example", token: "secret" }, fetchImpl).transcribe(audio, "en");
    expect(t).toEqual({ text: "I feel fine", languageCode: "en", confidence: 0.9 });
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).toBe("https://stt.example");
    expect(JSON.parse(init.body)).toEqual({ audioUrl: "https://rec.example/a.mp3", languageCode: "en" });
    expect(init.headers.Authorization).toBe("Bearer secret");
  });

  it("treats a missing confidence as 0 and errors as failures", async () => {
    const noConf = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ text: "hello" }) });
    expect((await new HttpSpeechProvider({ url: "https://s" }, noConf).transcribe(audio, "en")).confidence).toBe(0);
    const down = vi.fn().mockResolvedValue({ ok: false, status: 503, json: async () => ({}) });
    await expect(new HttpSpeechProvider({ url: "https://s" }, down).transcribe(audio, "en")).rejects.toThrow(/503/);
    const odd = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ words: [] }) });
    await expect(new HttpSpeechProvider({ url: "https://s" }, odd).transcribe(audio, "en")).rejects.toThrow(/unexpected/);
  });
});
