import { describe, expect, it } from "vitest";
import { MockVoiceAnswerExtractor } from "@/lib/ai/mock";
import type { VoiceAnswerExtractor } from "@/lib/ai/types";
import { EN_TEMPLATES } from "./__fixtures__/templates";
import { runCall, runDueCalls, type EngineDeps } from "./engine";
import { MOCK_SCENARIOS, MockCallDialer, type MockScenario } from "./mock-dialer";
import type { CallJob, CallRepository, CallResult } from "./types";

const scenario = (name: string): MockScenario => MOCK_SCENARIOS.find((s) => s.name === name)!;

const job: CallJob = {
  callId: "11111111-1111-1111-1111-111111111111",
  patientId: "p1",
  phone: "+250788100000",
  languageCode: "en",
  conditions: ["hypertension"],
  hospitalName: "Kigali Central",
  timezone: "Africa/Kigali",
  nextAppointmentAt: "2026-12-12T08:00:00Z",
  recordingConsent: true,
  templates: EN_TEMPLATES,
};

const deps = (name: string, extractor: VoiceAnswerExtractor = new MockVoiceAnswerExtractor()): EngineDeps => ({
  dialer: new MockCallDialer(() => scenario(name)),
  extractor,
  now: () => new Date("2026-12-08T08:00:00Z"),
});

describe("call engine", () => {
  it("stable patient: completed, routine, no alerts", async () => {
    const r = await runCall(job, deps("stable"));
    expect(r.status).toBe("completed");
    expect(r.assessment?.priority).toBe("routine");
    expect(r.alerts).toEqual([]);
    expect(r.responses.find((x) => x.question_key === "appointment")?.answer_text).toBe("will_attend");
  });

  it("patient who cannot afford medicine: urgent medication alert", async () => {
    const r = await runCall(job, deps("cannot_get_medicine"));
    expect(r.assessment?.priority).toBe("urgent");
    expect(r.assessment?.extraction.medication_access_barriers).toEqual(["cost"]);
    expect(r.alerts).toEqual(
      expect.arrayContaining([
        { alert_type: "medication_access_issue", priority: "urgent" },
        { alert_type: "callback_requested", priority: "urgent" },
      ]),
    );
  });

  it("patient who will miss the appointment: appointment-at-risk alert with reason", async () => {
    const r = await runCall(job, deps("will_miss_appointment"));
    expect(r.alerts).toEqual([{ alert_type: "appointment_at_risk", priority: "follow_up" }]);
    expect(r.assessment?.reasons.join(" ")).toContain("transport");
  });

  it("red-flag words in the open answer: emergency", async () => {
    const r = await runCall(job, deps("red_flag"));
    expect(r.assessment?.priority).toBe("emergency");
    expect(r.assessment?.escalate_to_human).toBe(true);
    expect(r.alerts.map((a) => a.alert_type)).toEqual(expect.arrayContaining(["red_flag_symptom", "urgent_phrase"]));
    expect(r.transcript?.text).toContain("chest pain");
  });

  it("still escalates urgent phrases when the AI returns garbage", async () => {
    const broken: VoiceAnswerExtractor = { name: "broken", extract: async () => ({ severity: "low" }) };
    const r = await runCall(job, deps("red_flag", broken));
    expect(r.assessment?.extraction.urgent_phrase_detected).toBe(true);
    expect(r.assessment?.priority).toBe("emergency");
    expect(r.alerts.map((a) => a.alert_type)).toContain("manual_review");
  });

  it("no answer: nothing assessed, status no_answer (scheduler retries)", async () => {
    const r = await runCall(job, deps("no_answer"));
    expect(r.status).toBe("no_answer");
    expect(r.assessment).toBeNull();
  });

  it("patient declines: completed with a manual-review alert", async () => {
    const r = await runCall(job, deps("declines"));
    expect(r.failure_reason).toBe("patient_declined");
    expect(r.alerts).toEqual([{ alert_type: "manual_review", priority: "follow_up" }]);
  });

  it("records only with consent", async () => {
    expect((await runCall(job, deps("stable"))).recording_url).toMatch(/^mock:\/\/recordings\//);
    expect((await runCall({ ...job, recordingConsent: false }, deps("stable"))).recording_url).toBeNull();
  });
});

describe("runDueCalls", () => {
  it("runs every claimed call and saves a result even when one fails", async () => {
    const saved: CallResult[] = [];
    const repo: CallRepository = {
      enqueueDueCalls: async () => 2,
      claimDueCalls: async () => ["a", "b"],
      loadJob: async (id) => {
        if (id === "b") throw new Error("patient record missing");
        return { ...job, callId: id };
      },
      recordResult: async (r) => {
        saved.push(r);
      },
    };
    const summary = await runDueCalls(repo, deps("stable"));
    expect(summary.enqueued).toBe(2);
    expect(saved.map((r) => [r.call_id, r.status])).toEqual([["a", "completed"], ["b", "failed"]]);
    expect(summary.calls[1]?.error).toBe("patient record missing");
  });
});
