import { describe, expect, it } from "vitest";
import { MockVoiceAnswerExtractor } from "@/lib/ai/mock";
import { MockSpeechProvider, MockTelephonyProvider } from "@/lib/telephony/mock";
import type { TelephonyProvider } from "@/lib/telephony/types";
import type { VoiceCallback } from "@/lib/telephony/africastalking/callback";
import { EN_TEMPLATES } from "./__fixtures__/templates";
import { handleVoiceCallback, missingAudio, startLiveCalls, type LiveConfig } from "./live";
import type { ScriptState } from "./script";
import type { CallJob, CallResult, LiveCall, LiveCallRepository } from "./types";

const config: LiveConfig = { publicBaseUrl: "https://afya.example", callbackToken: "tok" };
const job: CallJob = {
  callId: "c1", patientId: "p1", phone: "+250788100001", languageCode: "en", conditions: ["hypertension"],
  hospitalName: "Kigali Central", timezone: "Africa/Kigali", nextAppointmentAt: "2026-12-12T08:00:00Z",
  recordingConsent: true, templates: EN_TEMPLATES,
};

function memoryRepo(initial: Partial<LiveCall> = {}) {
  const call: LiveCall = { callId: "c1", status: "ringing", scriptState: null, startedAt: null, ...initial };
  const results: CallResult[] = [];
  const repo: LiveCallRepository = {
    enqueueDueCalls: async () => 1,
    claimDueCalls: async () => ["c1"],
    loadJob: async () => job,
    recordResult: async (r) => {
      results.push(r);
      call.status = r.status;
    },
    markDialing: async () => {},
    findLiveCall: async (sessionId) => (sessionId === "AT1" ? { ...call } : null),
    saveScriptState: async (_id, state: ScriptState, startedAt) => {
      call.scriptState = state;
      call.status = "in_progress";
      if (startedAt) call.startedAt = startedAt.toISOString();
    },
  };
  return { repo, call, results };
}

const cb = (o: Partial<VoiceCallback>): VoiceCallback => ({
  sessionId: "AT1", active: true, digits: null, recordingUrl: null, durationSeconds: null, hangupCause: null, clientRequestId: null, ...o,
});
const stepOf = (xml: string) => xml.match(/step=(\d+)/)?.[1] ?? null;
const now = () => new Date("2026-12-08T08:00:00Z");
const extractor = new MockVoiceAnswerExtractor();

describe("live call through webhooks", () => {
  it("runs the whole script and saves the result when the call ends", async () => {
    const { repo, results } = memoryRepo();
    const send = (o: Partial<VoiceCallback>, step: string | null) => handleVoiceCallback(repo, extractor, cb(o), { step }, config, now);

    let xml = await send({}, null);
    expect(xml).toContain("<GetDigits");
    expect(xml).toContain("Hello from Kigali Central.");
    const keypad: Record<string, string> = {
      "Adherence?": "1", "Supply?": "3", "Barrier?": "1", "Appointment on": "1", "Callback?": "1",
    };
    for (let i = 0; i < 12 && !xml.includes("Thank you"); i++) {
      const step = stepOf(xml);
      if (xml.includes("<Record")) {
        xml = await send({ recordingUrl: "https://rec.example/a.mp3" }, step);
      } else {
        const digit = Object.entries(keypad).find(([k]) => xml.includes(k))?.[1] ?? "1";
        xml = await send({ digits: digit }, step);
      }
    }
    expect(xml).toContain("<Say>Thank you, Kigali Central.</Say>");

    await send({ active: false, durationSeconds: 95, hangupCause: "NORMAL_CLEARING" }, null);
    const r = results[0]!;
    expect(r.status).toBe("completed");
    expect(r.duration_seconds).toBe(95);
    expect(r.assessment?.priority).toBe("urgent");
    expect(r.alerts.map((a) => a.alert_type)).toEqual(expect.arrayContaining(["medication_access_issue", "manual_review"]));
    expect(r.recording_url).toBe("https://rec.example/a.mp3");
    expect(r.assessment?.reasons).toContain("Listen to the patient's recorded answer");
  });

  it("a repeated webhook repeats the question instead of skipping ahead", async () => {
    const { repo, call } = memoryRepo();
    const first = await handleVoiceCallback(repo, extractor, cb({}), { step: null }, config, now);
    await handleVoiceCallback(repo, extractor, cb({ digits: "1" }), { step: stepOf(first) }, config, now);
    const answered = call.scriptState!.stepIndex;
    // Same (old) step again: no change.
    await handleVoiceCallback(repo, extractor, cb({ digits: "1" }), { step: stepOf(first) }, config, now);
    expect(call.scriptState!.stepIndex).toBe(answered);
  });

  it("an unanswered call is saved as no_answer so it is retried", async () => {
    const { repo, results } = memoryRepo();
    await handleVoiceCallback(repo, extractor, cb({ active: false, hangupCause: "NO_ANSWER" }), { step: null }, config, now);
    expect(results[0]?.status).toBe("no_answer");
  });

  it("hanging up part-way still saves the answers and asks a person to follow up", async () => {
    const { repo, results } = memoryRepo();
    const first = await handleVoiceCallback(repo, extractor, cb({}), { step: null }, config, now);
    await handleVoiceCallback(repo, extractor, cb({ digits: "1" }), { step: stepOf(first) }, config, now);
    await handleVoiceCallback(repo, extractor, cb({ active: false }), { step: null }, config, now);
    expect(results[0]?.failure_reason).toBe("hung_up_early");
    expect(results[0]?.alerts.map((a) => a.alert_type)).toContain("manual_review");
  });

  it("ignores sessions we did not start", async () => {
    const { repo, results } = memoryRepo();
    const xml = await handleVoiceCallback(repo, extractor, cb({ sessionId: "stranger" }), { step: null }, config, now);
    expect(xml).toBe('<?xml version="1.0" encoding="UTF-8"?><Response></Response>');
    expect(results).toHaveLength(0);
  });
});

describe("startLiveCalls", () => {
  it("does not call Kinyarwanda patients until every prompt has a recording", async () => {
    const rwJob = { ...job, languageCode: "rw" };
    expect(missingAudio(rwJob)).toContain("intro");
    expect(missingAudio(job)).toEqual([]);

    const { repo, results } = memoryRepo();
    repo.loadJob = async () => rwJob;
    const telephony = new MockTelephonyProvider();
    const summary = await startLiveCalls(repo, telephony, { now, webhookUrl: "https://afya.example/api/voice/africastalking" });
    expect(telephony.placed).toHaveLength(0);
    expect(summary.calls[0]?.status).toBe("cancelled");
    expect(results[0]?.alerts).toEqual([{ alert_type: "manual_review", priority: "follow_up" }]);
  });
});

describe("startLiveCalls through the telephony provider", () => {
  it("dials through the provider and marks the call as dialling", async () => {
    const { repo } = memoryRepo();
    const dialling: [string, string][] = [];
    repo.markDialing = async (callId, providerCallId) => {
      dialling.push([callId, providerCallId]);
    };
    const telephony = new MockTelephonyProvider();
    const summary = await startLiveCalls(repo, telephony, { now, webhookUrl: "https://afya.example/api/voice/africastalking" });
    expect(telephony.placed).toEqual([
      { callId: "c1", toPhone: "+250788100001", languageCode: "en", webhookUrl: "https://afya.example/api/voice/africastalking" },
    ]);
    expect(dialling).toEqual([["c1", "mock_c1"]]);
    expect(summary.calls).toEqual([{ callId: "c1", status: "ringing" }]);
  });

  it("saves a failed call when the provider can't queue it", async () => {
    const { repo, results } = memoryRepo();
    const telephony: TelephonyProvider = {
      name: "down",
      placeCall: async () => ({ providerCallId: "", status: "failed", error: "InsufficientBalance" }),
      hangUp: async () => {},
      parseWebhook: async () => {
        throw new Error("unused");
      },
    };
    const summary = await startLiveCalls(repo, telephony, { now, webhookUrl: "https://afya.example/api/voice/africastalking" });
    expect(results[0]?.status).toBe("failed");
    expect(results[0]?.failure_reason).toBe("InsufficientBalance");
    expect(summary.calls[0]?.error).toBe("InsufficientBalance");
  });
});

describe("speech-to-text after a live call", () => {
  async function runCallWithRecording(stt: Parameters<typeof handleVoiceCallback>[6]) {
    const { repo, results } = memoryRepo();
    const send = (o: Partial<VoiceCallback>, step: string | null) =>
      handleVoiceCallback(repo, extractor, cb(o), { step }, config, now, stt);
    let xml = await send({}, null);
    for (let i = 0; i < 12 && !xml.includes("Thank you"); i++) {
      const step = stepOf(xml);
      xml = xml.includes("<Record")
        ? await send({ recordingUrl: "https://rec.example/a.mp3" }, step)
        : await send({ digits: xml.includes("Callback?") ? "2" : "1" }, step);
    }
    await send({ active: false, durationSeconds: 80 }, null);
    return results[0]!;
  }

  it("uses the transcript so no one has to listen to the recording", async () => {
    const r = await runCallWithRecording({
      provider: new MockSpeechProvider("I am feeling well this week."),
      languages: new Set(["en"]),
      minConfidence: 0.6,
    });
    expect(r.transcript).toEqual({ language_code: "en", text: "I am feeling well this week.", confidence: 1 });
    expect(r.assessment?.reasons ?? []).not.toContain("Listen to the patient's recorded answer");
    expect(r.recording_url).toBe("https://rec.example/a.mp3");
  });

  it("without speech-to-text a person is asked to listen (the free default)", async () => {
    const r = await runCallWithRecording(null);
    expect(r.transcript).toBeNull();
    expect(r.assessment?.reasons).toContain("Listen to the patient's recorded answer");
    expect(r.alerts.map((a) => a.alert_type)).toContain("manual_review");
  });

  it("skips languages that are not switched on", async () => {
    const r = await runCallWithRecording({
      provider: new MockSpeechProvider("I am feeling well this week."),
      languages: new Set(["rw"]),
      minConfidence: 0.6,
    });
    expect(r.transcript).toBeNull();
    expect(r.assessment?.reasons).toContain("Listen to the patient's recorded answer");
  });
});

describe("live call through Twilio webhooks", () => {
  it("runs the script with TwiML and saves the result as a Twilio call", async () => {
    const { TWILIO } = await import("./live");
    const { results, repo } = memoryRepo();
    const providers: string[] = [];
    const find = repo.findLiveCall;
    repo.findLiveCall = async (id, cr, provider) => {
      providers.push(provider ?? "");
      return find(id, cr, provider);
    };
    const send = (o: Partial<VoiceCallback>, step: string | null) =>
      handleVoiceCallback(repo, extractor, cb(o), { step }, config, now, null, TWILIO);

    let xml = await send({}, null);
    expect(xml).toContain("<Gather");
    expect(xml).toContain("/api/voice/twilio?step=0&amp;callId=c1");
    for (let i = 0; i < 12 && !xml.includes("<Hangup/>"); i++) {
      const step = xml.match(/step=(\d+)/)?.[1] ?? null;
      xml = xml.includes("<Record") ? await send({ recordingUrl: "https://api.twilio.com/rec/RE1" }, step) : await send({ digits: "1" }, step);
    }
    expect(xml).toContain("<Hangup/>");

    await send({ active: false, durationSeconds: 61, hangupCause: "completed" }, null);
    expect(results[0]?.status).toBe("completed");
    expect(results[0]?.duration_seconds).toBe(61);
    expect(new Set(providers)).toEqual(new Set(["twilio"]));
  });

  it("an unanswered Twilio call is saved as no_answer", async () => {
    const { TWILIO } = await import("./live");
    const { results, repo } = memoryRepo();
    await handleVoiceCallback(repo, extractor, cb({ active: false, hangupCause: "no-answer" }), { step: null }, config, now, null, TWILIO);
    expect(results[0]?.status).toBe("no_answer");
  });
});
