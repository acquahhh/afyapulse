/**
 * Places outbound calls with Africa's Talking.
 * POST https://voice.africastalking.com/call (sandbox: voice.sandbox.africastalking.com)
 * headers: apikey, Accept: application/json; form: username, from, to, clientRequestId.
 * (Endpoint and fields match the official africastalking npm package.)
 */
export interface AfricasTalkingConfig {
  username: string;
  apiKey: string;
  sandbox: boolean;
  /** Your Africa's Talking voice number, E.164. */
  fromNumber: string;
}

export type PlaceCallOutcome =
  | { ok: true; sessionId: string }
  | { ok: false; reason: string };

type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body: string }) => Promise<{
  ok: boolean;
  status: number;
  text(): Promise<string>;
}>;

export class AfricasTalkingClient {
  constructor(
    private readonly config: AfricasTalkingConfig,
    private readonly fetchImpl: FetchLike = fetch as unknown as FetchLike,
  ) {}

  get voiceBaseUrl(): string {
    return this.config.sandbox ? "https://voice.sandbox.africastalking.com" : "https://voice.africastalking.com";
  }

  async placeCall(to: string, clientRequestId: string): Promise<PlaceCallOutcome> {
    const body = new URLSearchParams({
      username: this.config.username,
      from: this.config.fromNumber,
      to,
      clientRequestId,
    }).toString();

    let res;
    try {
      res = await this.fetchImpl(`${this.voiceBaseUrl}/call`, {
        method: "POST",
        headers: { apikey: this.config.apiKey, Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" },
        body,
      });
    } catch (e) {
      return { ok: false, reason: `network: ${e instanceof Error ? e.message : String(e)}` };
    }

    const raw = await res.text();
    let json: { entries?: { status?: string; sessionId?: string; phoneNumber?: string }[]; errorMessage?: string } = {};
    try {
      json = JSON.parse(raw);
    } catch {
      return { ok: false, reason: `http ${res.status}: ${raw.slice(0, 200)}` };
    }
    const entry = json.entries?.[0];
    if (!res.ok || !entry?.sessionId || (entry.status && entry.status.toLowerCase() !== "queued")) {
      return { ok: false, reason: `${json.errorMessage ?? entry?.status ?? `http ${res.status}`}`.slice(0, 300) };
    }
    return { ok: true, sessionId: entry.sessionId };
  }
}

export function africasTalkingConfigFromEnv(env: Record<string, string | undefined> = process.env): AfricasTalkingConfig {
  const username = env.AT_USERNAME;
  const apiKey = env.AT_API_KEY;
  const fromNumber = env.AT_VOICE_NUMBER;
  if (!username || !apiKey || !fromNumber) {
    throw new Error("Live calls need AT_USERNAME, AT_API_KEY and AT_VOICE_NUMBER in the server environment.");
  }
  return { username, apiKey, fromNumber, sandbox: (env.AT_ENV ?? "sandbox") !== "live" };
}
