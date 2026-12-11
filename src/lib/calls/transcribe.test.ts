import { describe, expect, it } from "vitest";
import { MockSpeechProvider } from "@/lib/telephony/mock";
import type { AudioRef, SpeechProvider, Transcript } from "@/lib/telephony/types";
import type { ScriptState } from "./script";
import { transcribeRecordedAnswers } from "./transcribe";

const state: ScriptState = {
  stepIndex: -1, retries: 0, declined: false, finished: true,
  answers: {
    intro: { kind: "dtmf", digit: "1", value: "continue" },
    wellbeing: { kind: "voice", transcript: "", recordingUrl: "https://rec.example/a.mp3" },
  },
};

function fixed(text: string, confidence: number): SpeechProvider {
  return {
    name: "fixed",
    synthesize: async (): Promise<AudioRef> => ({ url: "", mimeType: "", durationMs: 0 }),
    transcribe: async (_a, languageCode): Promise<Transcript> => ({ text, languageCode, confidence }),
  };
}

describe("transcribeRecordedAnswers", () => {
  it("fills in the text of recorded answers", async () => {
    const out = await transcribeRecordedAnswers(state, "en", { provider: fixed("I am well", 0.92), languages: new Set(["en"]), minConfidence: 0.6 });
    expect(out.answers.wellbeing).toEqual({ kind: "voice", transcript: "I am well", recordingUrl: "https://rec.example/a.mp3", confidence: 0.92 });
    expect(out.answers.intro).toEqual(state.answers.intro);
  });

  it("leaves the answer for a person when the service is unsure, fails, or is off", async () => {
    const unsure = await transcribeRecordedAnswers(state, "en", { provider: fixed("maybe", 0.3), languages: new Set(["en"]), minConfidence: 0.6 });
    expect(unsure.answers.wellbeing).toEqual(state.answers.wellbeing);

    const broken: SpeechProvider = { ...fixed("", 1), transcribe: async () => { throw new Error("down"); } };
    const failed = await transcribeRecordedAnswers(state, "en", { provider: broken, languages: new Set(["en"]), minConfidence: 0 });
    expect(failed.answers.wellbeing).toEqual(state.answers.wellbeing);

    expect(await transcribeRecordedAnswers(state, "en", null)).toBe(state);
    const rw = await transcribeRecordedAnswers(state, "rw", { provider: new MockSpeechProvider("x"), languages: new Set(["en"]), minConfidence: 0 });
    expect(rw).toBe(state);
  });
});
