/** Rules for prompt recordings (shared by upload and serving). */

export const MAX_RECORDING_BYTES = 5 * 1024 * 1024;

const TYPES: Record<string, string> = { mp3: "audio/mpeg", wav: "audio/wav" };

/** "mp3" | "wav" from a file name, or null if not allowed. */
export function recordingExtension(fileName: string): "mp3" | "wav" | null {
  const ext = fileName.toLowerCase().split(".").pop();
  return ext === "mp3" || ext === "wav" ? ext : null;
}

export function contentTypeFor(path: string): string {
  return TYPES[path.split(".").pop() ?? ""] ?? "application/octet-stream";
}

export function isSafeSegment(value: string, kind: "lang" | "key"): boolean {
  return kind === "lang" ? /^[a-z]{2,3}$/.test(value) : /^[a-z_]{2,40}$/.test(value);
}

/** Storage path for a new recording; a new name each time so caches never serve an old file. */
export function recordingPath(lang: string, key: string, ext: "mp3" | "wav", now = Date.now()): string {
  return `${lang}/${key}/${key}-${now}.${ext}`;
}

/** What to say instead of a placeholder when recording (audio can't change per patient). */
export function recordingHints(text: string): string[] {
  const hints: string[] = [];
  if (text.includes("{hospital_name}")) hints.push('Say "your hospital" (or the hospital\'s name if only one hospital uses it) instead of {hospital_name}.');
  if (text.includes("{appointment_date}")) hints.push('Say "your next appointment" instead of the date {appointment_date}.');
  return hints;
}
