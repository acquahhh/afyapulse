/**
 * Places outbound calls with Twilio's REST API:
 * POST https://api.twilio.com/2010-04-01/Accounts/{AccountSid}/Calls.json (basic auth),
 * form fields To, From, Url, Method, StatusCallback, StatusCallbackMethod, Timeout
 * (names as in Twilio's official npm package).
 */
export interface TwilioConfig {
  accountSid: string;
  authToken: string;
  /** Your Twilio phone number, E.164. */
  fromNumber: string;
}

type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body: string }) => Promise<{
  ok: boolean;
  status: number;
  text(): Promise<string>;
}>;

export type TwilioPlaceOutcome = { ok: true; callSid: string } | { ok: false; reason: string };

export class TwilioClient {
  constructor(
    private readonly config: TwilioConfig,
    private readonly fetchImpl: FetchLike = fetch as unknown as FetchLike,
  ) {}

  async placeCall(to: string, url: string, statusCallback: string): Promise<TwilioPlaceOutcome> {
    const body = new URLSearchParams({
      To: to,
      From: this.config.fromNumber,
      Url: url,
      Method: "POST",
      StatusCallback: statusCallback,
      StatusCallbackMethod: "POST",
      Timeout: "30",
    }).toString();
    const auth = Buffer.from(`${this.config.accountSid}:${this.config.authToken}`).toString("base64");

    let res;
    try {
      res = await this.fetchImpl(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(this.config.accountSid)}/Calls.json`, {
        method: "POST",
        headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
        body,
      });
    } catch (e) {
      return { ok: false, reason: `network: ${e instanceof Error ? e.message : String(e)}` };
    }
    const raw = await res.text();
    let json: { sid?: string; message?: string; code?: number } = {};
    try {
      json = JSON.parse(raw);
    } catch {
      return { ok: false, reason: `http ${res.status}: ${raw.slice(0, 200)}` };
    }
    if (!res.ok || !json.sid) {
      return { ok: false, reason: `${json.code ? `Twilio ${json.code}: ` : ""}${json.message ?? `http ${res.status}`}`.slice(0, 300) };
    }
    return { ok: true, callSid: json.sid };
  }
}

export function twilioConfigFromEnv(env: Record<string, string | undefined> = process.env): TwilioConfig {
  const accountSid = env.TWILIO_ACCOUNT_SID;
  const authToken = env.TWILIO_AUTH_TOKEN;
  const fromNumber = env.TWILIO_FROM_NUMBER;
  if (!accountSid || !authToken || !fromNumber) {
    throw new Error("Twilio calls need TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and TWILIO_FROM_NUMBER in the server environment.");
  }
  return { accountSid, authToken, fromNumber };
}
