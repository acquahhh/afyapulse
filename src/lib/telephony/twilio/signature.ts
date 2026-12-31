import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Twilio signs every webhook: X-Twilio-Signature = base64(HMAC-SHA1(authToken, url + sorted form fields)).
 * Same algorithm as Twilio's official npm package (getExpectedTwilioSignature / validateRequest).
 */
export function twilioSignature(authToken: string, url: string, params: Record<string, string>): string {
  const data = Object.keys(params)
    .sort()
    .reduce((acc, key) => acc + key + params[key], url);
  return createHmac("sha1", authToken).update(Buffer.from(data, "utf-8")).digest("base64");
}

function withAndWithoutPort(url: string): string[] {
  const u = new URL(url);
  const defaultPort = u.protocol === "https:" ? "443" : "80";
  const withoutPort = url.replace(/^(https?:\/\/[^/:]+):(443|80)(?=\/|\?|$)/, "$1");
  const withPort = u.port ? url : url.replace(/^(https?:\/\/[^/]+)/, `$1:${defaultPort}`);
  return [...new Set([url, withoutPort, withPort])];
}

/** True when the signature matches; Twilio may have signed the URL with or without the default port. */
export function isValidTwilioRequest(authToken: string, signature: string | null, url: string, params: Record<string, string>): boolean {
  if (!authToken || !signature) return false;
  const given = Buffer.from(signature);
  return withAndWithoutPort(url).some((candidate) => {
    const expected = Buffer.from(twilioSignature(authToken, candidate, params));
    return expected.length === given.length && timingSafeEqual(expected, given);
  });
}
