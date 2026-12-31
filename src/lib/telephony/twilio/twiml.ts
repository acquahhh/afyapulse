/** TwiML for Twilio voice calls (verbs and attributes match Twilio's official npm package). */
import { escapeXml, type Prompt, type VoiceAction } from "../africastalking/xml";

function promptXml(p: Prompt): string {
  return "play" in p ? `<Play>${escapeXml(p.play)}</Play>` : `<Say>${escapeXml(p.say)}</Say>`;
}

/** Same actions as the Africa's Talking XML, rendered as TwiML. */
export function buildTwiml(actions: VoiceAction[]): string {
  const body = actions
    .map((a) => {
      switch (a.type) {
        case "getDigits":
          return `<Gather input="dtmf" numDigits="${a.numDigits}" timeout="${a.timeoutSeconds}" finishOnKey="#" action="${escapeXml(a.callbackUrl)}" method="POST">${promptXml(a.prompt)}</Gather>`;
        case "record":
          // TwiML plays the prompt first, then <Record> captures the answer.
          return `${promptXml(a.prompt)}<Record action="${escapeXml(a.callbackUrl)}" method="POST" maxLength="${a.maxLengthSeconds}" timeout="${a.timeoutSeconds}" finishOnKey="#" playBeep="true" trim="trim-silence"/>`;
        case "speak":
          return `${promptXml(a.prompt)}<Hangup/>`;
        case "redirect":
          return `<Redirect method="POST">${escapeXml(a.url)}</Redirect>`;
      }
    })
    .join("");
  return `<?xml version="1.0" encoding="UTF-8"?><Response>${body}</Response>`;
}
