/**
 * Turn what staff type into an E.164 number. Rwanda (+250) is the default country:
 *   "0788 123 456" -> "+250788123456"
 *   "250788123456" -> "+250788123456"
 *   "+254 712 345678" -> "+254712345678"
 * Returns null if the result is not a plausible international number.
 */
export function normalisePhone(input: string, defaultCountryCode = "250"): string | null {
  const cleaned = input.trim().replace(/[\s().-]/g, "");
  let e164: string;
  if (cleaned.startsWith("+")) e164 = cleaned;
  else if (cleaned.startsWith("00")) e164 = `+${cleaned.slice(2)}`;
  else if (cleaned.startsWith(defaultCountryCode)) e164 = `+${cleaned}`;
  else if (cleaned.startsWith("0")) e164 = `+${defaultCountryCode}${cleaned.slice(1)}`;
  else return null;

  if (!/^\+[1-9]\d{7,14}$/.test(e164)) return null;
  // Rwandan mobile numbers: +250 7X XXX XXXX (9 digits after the country code).
  if (e164.startsWith("+250") && !/^\+2507\d{8}$/.test(e164)) return null;
  return e164;
}
