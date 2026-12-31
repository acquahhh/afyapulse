import type { NextRequest } from "next/server";
import { TWILIO, handleVoiceCallback } from "@/lib/calls/live";
import { getSpeechToText, getVoiceExtractor } from "@/lib/calls/providers";
import { SupabaseCallRepository } from "@/lib/calls/supabase-repo";
import { createAdminClient } from "@/lib/supabase/admin";
import { parseTwilioCallback } from "@/lib/telephony/twilio/callback";
import { isValidTwilioRequest } from "@/lib/telephony/twilio/signature";
import { buildTwiml } from "@/lib/telephony/twilio/twiml";

export const dynamic = "force-dynamic";

const twiml = (body: string, status = 200) =>
  new Response(body, { status, headers: { "Content-Type": "text/xml; charset=utf-8" } });

function speechToTextOrNull() {
  try {
    return getSpeechToText();
  } catch (e) {
    console.error("speech-to-text is misconfigured", e instanceof Error ? e.message : e);
    return null;
  }
}

/**
 * Twilio voice webhook. Twilio is given this URL with every call, so nothing needs setting in
 * the Twilio console. Every request must carry a valid X-Twilio-Signature (signed with
 * TWILIO_AUTH_TOKEN over the exact public URL), and we only act on calls we placed.
 */
export async function POST(request: NextRequest) {
  const publicBaseUrl = process.env.PUBLIC_BASE_URL;
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  if (!publicBaseUrl || !authToken) {
    console.error("PUBLIC_BASE_URL and TWILIO_AUTH_TOKEN must be set for Twilio calls");
    return twiml(buildTwiml([]), 500);
  }

  const form: Record<string, string> = {};
  for (const [k, v] of (await request.formData()).entries()) if (typeof v === "string") form[k] = v;

  // Twilio signed the public address it called (the tunnel or domain), not the local one we see.
  const signedUrl = `${publicBaseUrl}${request.nextUrl.pathname}${request.nextUrl.search}`;
  if (!isValidTwilioRequest(authToken, request.headers.get("x-twilio-signature"), signedUrl, form)) {
    return new Response("unauthorised", { status: 401 });
  }

  const cb = parseTwilioCallback(form, request.nextUrl.searchParams);
  if (!cb) return twiml(buildTwiml([]), 400);

  try {
    const body = await handleVoiceCallback(
      new SupabaseCallRepository(createAdminClient()),
      getVoiceExtractor(),
      cb,
      { step: request.nextUrl.searchParams.get("step") },
      { publicBaseUrl, callbackToken: "" },
      () => new Date(),
      speechToTextOrNull(),
      TWILIO,
    );
    return twiml(body);
  } catch (e) {
    console.error("Twilio voice callback failed", e);
    return twiml(buildTwiml([]), 500);
  }
}
