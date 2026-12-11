import type { SpeechProvider } from "@/lib/telephony/types";
import type { ScriptState } from "./script";

/** Speech-to-text settings. null (the default) = recorded answers stay for a person to listen to. */
export interface SpeechToText {
  provider: SpeechProvider;
  /** Only these languages are transcribed. Kinyarwanda stays off until tested on real recordings. */
  languages: ReadonlySet<string>;
  /** Transcripts below this confidence are not used; a person listens instead. */
  minConfidence: number;
}

/**
 * Fill in the text of recorded (spoken) answers. Never throws: if the service fails or is
 * unsure, the answer keeps only its recording and the call result asks a person to listen.
 */
export async function transcribeRecordedAnswers(
  state: ScriptState,
  languageCode: string,
  stt: SpeechToText | null,
): Promise<ScriptState> {
  if (!stt || !stt.languages.has(languageCode)) return state;

  const answers = { ...state.answers };
  for (const [key, answer] of Object.entries(state.answers)) {
    if (answer.kind !== "voice" || answer.transcript || !answer.recordingUrl) continue;
    try {
      const t = await stt.provider.transcribe(
        // Africa's Talking recordings are mp3; the length is not known here.
        { url: answer.recordingUrl, mimeType: "audio/mpeg", durationMs: 0 },
        languageCode,
      );
      if (t.text && t.confidence >= stt.minConfidence) {
        answers[key] = { ...answer, transcript: t.text, confidence: t.confidence };
      }
    } catch (e) {
      console.error(`speech-to-text failed for answer "${key}"`, e instanceof Error ? e.message : e);
    }
  }
  return { ...state, answers };
}
