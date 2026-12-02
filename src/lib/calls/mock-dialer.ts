import type { PatientInput, ScriptAction } from "./script";
import type { CallDialer, CallJob, CallSession, DialOutcome } from "./types";

/**
 * A pretend patient for VOICE_PROVIDER_MODE=mock. No real phone call is made.
 */
export interface MockScenario {
  name: string;
  answers: boolean;
  /** question key -> keypad digit */
  keypad: Record<string, string>;
  /** what the patient "says" for the open question */
  wellbeing: string;
}

export const MOCK_SCENARIOS: readonly MockScenario[] = [
  {
    name: "stable",
    answers: true,
    keypad: { intro: "1", med_adherence: "1", med_supply: "1", appointment: "1", callback: "2" },
    wellbeing: "I am feeling well this week.",
  },
  {
    name: "cannot_get_medicine",
    answers: true,
    keypad: { intro: "1", med_adherence: "2", med_supply: "3", med_barrier: "1", appointment: "1", callback: "1" },
    wellbeing: "I feel okay but I could not buy my medicine this week.",
  },
  {
    name: "will_miss_appointment",
    answers: true,
    keypad: { intro: "1", med_adherence: "1", med_supply: "1", appointment: "2", appointment_barrier: "1", callback: "2" },
    wellbeing: "I am fine.",
  },
  {
    name: "red_flag",
    answers: true,
    keypad: {
      intro: "1", med_adherence: "1", med_supply: "2", med_barrier: "2",
      appointment: "3", appointment_barrier: "4", callback: "1",
    },
    wellbeing: "Since yesterday I have chest pain and I get short of breath when walking.",
  },
  { name: "no_answer", answers: false, keypad: {}, wellbeing: "" },
  { name: "declines", answers: true, keypad: { intro: "2" }, wellbeing: "" },
];

/** Mock only: the scenario is chosen by the last digit of the phone number, so demos are predictable. */
export function scenarioForPhone(phone: string): MockScenario {
  const last = Number(phone.at(-1) ?? "0");
  return MOCK_SCENARIOS[last % MOCK_SCENARIOS.length]!;
}

class MockSession implements CallSession {
  readonly spoken: ScriptAction[] = [];
  constructor(
    readonly providerCallId: string,
    private readonly scenario: MockScenario,
    private readonly recordingUrl: string | null,
  ) {}

  async respond(action: ScriptAction): Promise<PatientInput> {
    this.spoken.push(action);
    if (action.type === "ask_dtmf") {
      const digit = this.scenario.keypad[action.key];
      return digit ? { digit } : { timeout: true };
    }
    if (action.type === "record") return { transcript: this.scenario.wellbeing };
    return { timeout: true };
  }

  async end() {
    return { recordingUrl: this.recordingUrl };
  }
}

export class MockCallDialer implements CallDialer {
  readonly name = "mock";
  constructor(private readonly pick: (job: CallJob) => MockScenario = (job) => scenarioForPhone(job.phone)) {}

  async dial(job: CallJob, opts: { record: boolean }): Promise<DialOutcome> {
    const scenario = this.pick(job);
    const providerCallId = `mock_${job.callId}`;
    if (!scenario.answers) return { answered: false, status: "no_answer", providerCallId, reason: "mock: patient did not answer" };
    const recordingUrl = opts.record ? `mock://recordings/${job.callId}.wav` : null;
    return { answered: true, session: new MockSession(providerCallId, scenario, recordingUrl) };
  }
}
