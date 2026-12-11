/**
 * The check-in call script as a pure state machine.
 *
 * `startScript()` returns the first action; `advanceScript()` takes the patient's
 * input (a keypad digit, a recorded answer, or a timeout) and returns the next action.
 * No I/O happens here, so the same logic can be driven by the mock patient now and by
 * a live provider's webhooks later (persisting `ScriptState` between requests).
 *
 * The script only asks questions and reads back fixed text. It never gives medical advice.
 */

export type AnswerType = "dtmf" | "voice" | "say";

export interface QuestionTemplate {
  key: string;
  answerType: AnswerType;
  text: string;
  /** keypad digit -> stored value */
  options: Record<string, string>;
  sortOrder: number;
  /** Pre-recorded prompt (https). Required for languages without text-to-speech. */
  audioUrl?: string | null;
}

export interface ScriptContext {
  hospitalName: string;
  /** Already formatted for the patient's language, or null when there is no upcoming appointment. */
  appointmentDate: string | null;
  /** Patient agreed to recording: only then is the spoken (recorded) question asked. */
  canRecord: boolean;
}

export type Answer =
  | { kind: "dtmf"; digit: string; value: string }
  | {
      kind: "voice";
      transcript: string;
      recordingUrl?: string;
      /** Speech-to-text confidence (0-1) when the text was made from the recording. */
      confidence?: number;
    }
  | { kind: "none" };

export type ScriptAction =
  | { type: "ask_dtmf"; key: string; text: string; audioUrl: string | null; validDigits: string[] }
  | { type: "record"; key: string; text: string; audioUrl: string | null }
  | { type: "hangup"; text: string; audioUrl: string | null };

export type PatientInput =
  | { digit: string }
  | { transcript: string; recordingUrl?: string }
  | { timeout: true };

export interface ScriptState {
  /** Index of the step currently waiting for input; -1 when finished. */
  stepIndex: number;
  retries: number;
  answers: Record<string, Answer>;
  declined: boolean;
  finished: boolean;
}

export interface Step {
  template: QuestionTemplate;
  text: string;
  when: (answers: Record<string, Answer>, ctx: ScriptContext) => boolean;
}

export const MAX_RETRIES = 1;

const valueOf = (answers: Record<string, Answer>, key: string): string | null => {
  const a = answers[key];
  return a?.kind === "dtmf" ? a.value : null;
};

/** When each question is asked. Questions not listed are always asked. */
const CONDITIONS: Record<string, Step["when"]> = {
  med_barrier: (a) => ["running_low", "run_out"].includes(valueOf(a, "med_supply") ?? ""),
  appointment: (_a, ctx) => ctx.appointmentDate !== null,
  appointment_barrier: (a) => ["will_not_attend", "unsure"].includes(valueOf(a, "appointment") ?? ""),
  wellbeing: (_a, ctx) => ctx.canRecord,
  new_problem: (_a, ctx) => !ctx.canRecord,
};

function fill(text: string, ctx: ScriptContext): string {
  return text
    .replaceAll("{hospital_name}", ctx.hospitalName)
    .replaceAll("{appointment_date}", ctx.appointmentDate ?? "");
}

export function buildScript(templates: QuestionTemplate[], ctx: ScriptContext): Step[] {
  const keys = new Set(templates.map((t) => t.key));
  for (const required of ["intro", "closing"]) {
    if (!keys.has(required)) throw new Error(`Call script is missing the "${required}" question`);
  }
  return [...templates]
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((template) => ({
      template,
      text: fill(template.text, ctx),
      when: CONDITIONS[template.key] ?? (() => true),
    }));
}

function actionFor(step: Step): ScriptAction {
  const { template, text } = step;
  const audioUrl = template.audioUrl ?? null;
  switch (template.answerType) {
    case "dtmf":
      return { type: "ask_dtmf", key: template.key, text, audioUrl, validDigits: Object.keys(template.options) };
    case "voice":
      return { type: "record", key: template.key, text, audioUrl };
    case "say":
      return { type: "hangup", text, audioUrl };
  }
}

function nextStep(steps: Step[], from: number, state: ScriptState, ctx: ScriptContext): { state: ScriptState; action: ScriptAction } {
  for (let i = from; i < steps.length; i++) {
    const step = steps[i]!;
    if (!step.when(state.answers, ctx)) continue;
    const action = actionFor(step);
    const finished = action.type === "hangup";
    return { state: { ...state, stepIndex: finished ? -1 : i, retries: 0, finished }, action };
  }
  // No closing step reached (should not happen: buildScript requires one).
  return { state: { ...state, stepIndex: -1, finished: true }, action: { type: "hangup", text: "", audioUrl: null } };
}

export function startScript(steps: Step[], ctx: ScriptContext): { state: ScriptState; action: ScriptAction } {
  const initial: ScriptState = { stepIndex: 0, retries: 0, answers: {}, declined: false, finished: false };
  return nextStep(steps, 0, initial, ctx);
}

export function advanceScript(
  steps: Step[],
  state: ScriptState,
  input: PatientInput,
  ctx: ScriptContext,
): { state: ScriptState; action: ScriptAction } {
  if (state.finished) throw new Error("Call script has already finished");
  const step = steps[state.stepIndex];
  if (!step) throw new Error(`Invalid script step ${state.stepIndex}`);
  const { template } = step;

  let answer: Answer | null = null;
  if (template.answerType === "dtmf" && "digit" in input) {
    const value = template.options[input.digit];
    if (value !== undefined) answer = { kind: "dtmf", digit: input.digit, value };
  } else if (template.answerType === "voice" && "transcript" in input && (input.transcript.trim() || input.recordingUrl)) {
    answer = {
      kind: "voice",
      transcript: input.transcript.trim(),
      ...(input.recordingUrl ? { recordingUrl: input.recordingUrl } : {}),
    };
  }

  if (!answer) {
    // Invalid key or silence: repeat the question once, then move on unanswered.
    if (state.retries < MAX_RETRIES) {
      return { state: { ...state, retries: state.retries + 1 }, action: actionFor(step) };
    }
    answer = { kind: "none" };
  }

  const answers = { ...state.answers, [template.key]: answer };

  // The patient can end the call at the start; we then only say goodbye.
  if (template.key === "intro" && (answer.kind !== "dtmf" || answer.value !== "continue")) {
    const closing = steps.findIndex((s) => s.template.key === "closing");
    return nextStep(steps, closing, { ...state, answers, declined: true }, ctx);
  }

  return nextStep(steps, state.stepIndex + 1, { ...state, answers }, ctx);
}

/** The action for the step the script is waiting on (used to repeat it, e.g. after a duplicate webhook). */
export function currentAction(steps: Step[], state: ScriptState): ScriptAction {
  const step = steps[state.stepIndex];
  if (state.finished || !step) {
    const closing = steps.find((s) => s.template.key === "closing");
    return { type: "hangup", text: closing?.text ?? "", audioUrl: closing?.template.audioUrl ?? null };
  }
  return actionFor(step);
}
