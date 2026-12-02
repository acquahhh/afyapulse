/** Africa's Talking voice XML (actions confirmed against the official africastalking npm package). */

export function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

export type Prompt = { say: string } | { play: string };

function promptXml(p: Prompt): string {
  return "play" in p ? `<Play url="${escapeXml(p.play)}"/>` : `<Say>${escapeXml(p.say)}</Say>`;
}

export type VoiceAction =
  | { type: "getDigits"; prompt: Prompt; callbackUrl: string; numDigits: number; timeoutSeconds: number }
  | { type: "record"; prompt: Prompt; callbackUrl: string; maxLengthSeconds: number; timeoutSeconds: number }
  | { type: "speak"; prompt: Prompt }
  | { type: "redirect"; url: string };

export function buildVoiceResponse(actions: VoiceAction[]): string {
  const body = actions
    .map((a) => {
      switch (a.type) {
        case "getDigits":
          return `<GetDigits numDigits="${a.numDigits}" timeout="${a.timeoutSeconds}" finishOnKey="#" callbackUrl="${escapeXml(a.callbackUrl)}">${promptXml(a.prompt)}</GetDigits>`;
        case "record":
          return `<Record finishOnKey="#" maxLength="${a.maxLengthSeconds}" timeout="${a.timeoutSeconds}" trimSilence="true" playBeep="true" callbackUrl="${escapeXml(a.callbackUrl)}">${promptXml(a.prompt)}</Record>`;
        case "speak":
          return promptXml(a.prompt);
        case "redirect":
          return `<Redirect>${escapeXml(a.url)}</Redirect>`;
      }
    })
    .join("");
  return `<?xml version="1.0" encoding="UTF-8"?><Response>${body}</Response>`;
}
