import { describe, expect, it } from "vitest";
import { EN_TEMPLATES } from "./__fixtures__/templates";
import { advanceScript, buildScript, startScript, type PatientInput, type ScriptAction, type ScriptContext } from "./script";

const ctx: ScriptContext = { hospitalName: "Kigali Central", appointmentDate: "12 December 2026", canRecord: true };

function run(inputs: Record<string, PatientInput[]>, c: ScriptContext = ctx) {
  const steps = buildScript(EN_TEMPLATES, c);
  let { state, action } = startScript(steps, c);
  const asked: ScriptAction[] = [action];
  const queue = Object.fromEntries(Object.entries(inputs).map(([k, v]) => [k, [...v]]));
  while (!state.finished) {
    const key = action.type === "hangup" ? "" : action.key;
    const input = queue[key]?.shift() ?? { timeout: true as const };
    ({ state, action } = advanceScript(steps, state, input, c));
    asked.push(action);
  }
  return { state, asked, keys: asked.map((a) => (a.type === "hangup" ? "closing" : a.key)) };
}

describe("call script", () => {
  it("fills placeholders", () => {
    const { asked } = run({ intro: [{ digit: "1" }] });
    expect(asked[0]?.text).toBe("Hello from Kigali Central.");
    expect(asked.find((a) => a.type === "ask_dtmf" && a.key === "appointment")?.text).toContain("12 December 2026");
  });

  it("skips follow-up questions that do not apply", () => {
    const { keys } = run({
      intro: [{ digit: "1" }], med_adherence: [{ digit: "1" }], med_supply: [{ digit: "1" }],
      appointment: [{ digit: "1" }], wellbeing: [{ transcript: "fine" }], callback: [{ digit: "2" }],
    });
    expect(keys).toEqual(["intro", "med_adherence", "med_supply", "appointment", "wellbeing", "callback", "closing"]);
  });

  it("asks why when medicine runs out or the patient may miss the appointment", () => {
    const { keys, state } = run({
      intro: [{ digit: "1" }], med_adherence: [{ digit: "1" }], med_supply: [{ digit: "3" }], med_barrier: [{ digit: "1" }],
      appointment: [{ digit: "2" }], appointment_barrier: [{ digit: "1" }],
    });
    expect(keys).toContain("med_barrier");
    expect(keys).toContain("appointment_barrier");
    expect(state.answers.med_barrier).toEqual({ kind: "dtmf", digit: "1", value: "cost" });
  });

  it("does not ask about an appointment when there is none", () => {
    const { keys } = run({ intro: [{ digit: "1" }] }, { ...ctx, appointmentDate: null });
    expect(keys).not.toContain("appointment");
  });

  it("repeats a question once after a wrong key, then moves on", () => {
    const { asked, state } = run({ intro: [{ digit: "1" }], med_adherence: [{ digit: "9" }, { digit: "9" }] });
    expect(asked.filter((a) => a.type === "ask_dtmf" && a.key === "med_adherence")).toHaveLength(2);
    expect(state.answers.med_adherence).toEqual({ kind: "none" });
  });

  it("ends politely when the patient presses 2 at the start", () => {
    const { keys, state } = run({ intro: [{ digit: "2" }] });
    expect(keys).toEqual(["intro", "closing"]);
    expect(state.declined).toBe(true);
  });

  it("without recording consent, asks a keypad question instead of recording", () => {
    const { keys } = run({ intro: [{ digit: "1" }] }, { ...ctx, canRecord: false });
    expect(keys).toContain("new_problem");
    expect(keys).not.toContain("wellbeing");
    expect(run({ intro: [{ digit: "1" }] }).keys).not.toContain("new_problem");
  });

  it("keeps the recording URL of a spoken answer", () => {
    const { state } = run({ intro: [{ digit: "1" }], wellbeing: [{ transcript: "", recordingUrl: "https://rec/1.mp3" }] });
    expect(state.answers.wellbeing).toEqual({ kind: "voice", transcript: "", recordingUrl: "https://rec/1.mp3" });
  });
});
