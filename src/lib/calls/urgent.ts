/**
 * Deterministic safety net for open (voice) answers. Runs on every transcript,
 * in addition to and independently of the LLM, so an urgent phrase escalates
 * to a human even if the model misses it or fails.
 *
 * Kinyarwanda phrases are DRAFTS and must be reviewed by a native speaker.
 */

const URGENT_PHRASES: Record<string, string[]> = {
  en: [
    "chest pain",
    "pain in my chest",
    "can't breathe",
    "cannot breathe",
    "difficulty breathing",
    "short of breath",
    "fainted",
    "passed out",
    "collapsed",
    "can't move my arm",
    "can't move my leg",
    "one side",
    "slurred",
    "confused",
    "emergency",
    "help me",
    "dying",
    "kill myself",
    "suicide",
  ],
  rw: [
    "ububabare mu gituza",
    "kubabara mu gituza",
    "sinshobora guhumeka",
    "guhumeka nabi",
    "nataye ubwenge",
    "naguye igihumure",
    "ndapfa",
    "ntabara",
    "ndashaka kwiyahura",
  ],
};

function normalise(text: string): string {
  return text.toLowerCase().replace(/[’`]/g, "'").replace(/\s+/g, " ");
}

/** Returns the urgent phrases found (any language list is checked, since patients mix languages). */
export function findUrgentPhrases(transcript: string): string[] {
  const t = normalise(transcript);
  const found: string[] = [];
  for (const list of Object.values(URGENT_PHRASES)) {
    for (const phrase of list) if (t.includes(phrase)) found.push(phrase);
  }
  return found;
}
