import { describe, expect, it } from "vitest";
import { MockVoiceAnswerExtractor } from "@/lib/ai/mock";
import type { AfricasTalkingClient } from "@/lib/telephony/africastalking/client";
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
    let dialled = false;
    const client = { placeCall: async () => ((dialled = true), { ok: true, sessionId: "x" }) } as unknown as AfricasTalkingClient;
    const summary = await startLiveCalls(repo, client, { now });
    expect(dialled).toBe(false);
    expect(summary.calls[0]?.status).toBe("cancelled");
    expect(results[0]?.alerts).toEqual([{ alert_type: "manual_review", priority: "follow_up" }]);
  });
});
