import { timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";
import { handleVoiceCallback } from "@/lib/calls/live";
import { getSpeechToText, getVoiceExtractor } from "@/lib/calls/providers";
import { SupabaseCallRepository } from "@/lib/calls/supabase-repo";
import { createAdminClient } from "@/lib/supabase/admin";
import { parseVoiceCallback } from "@/lib/telephony/africastalking/callback";
import { buildVoiceResponse } from "@/lib/telephony/africastalking/xml";

export const dynamic = "force-dynamic";

const xml = (body: string, status = 200) =>
  new Response(body, { status, headers: { "Content-Type": "application/xml; charset=utf-8" } });

function tokenOk(given: string | null): boolean {
  const secret = process.env.AT_CALLBACK_TOKEN;
  if (!secret || secret.length < 16 || !given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** A speech-to-text setup mistake must never stop a call: log it and let a person listen instead. */
function speechToTextOrNull() {
  try {
    return getSpeechToText();
  } catch (e) {
    console.error("speech-to-text is misconfigured", e instanceof Error ? e.message : e);
    return null;
  }
}

/**
 * Africa's Talking voice callback. Configure it for your voice number as:
 *   https://<your-domain>/api/voice/africastalking?token=<AT_CALLBACK_TOKEN>
 * Africa's Talking does not sign callbacks, so the secret token in the URL is what
 * keeps strangers out; we also only act on sessions we started ourselves.
 */
export async function POST(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  if (!tokenOk(params.get("token"))) return new Response("unauthorised", { status: 401 });

  const form: Record<string, string> = {};
  for (const [k, v] of (await request.formData()).entries()) if (typeof v === "string") form[k] = v;
  const cb = parseVoiceCallback(form);
  if (!cb) return xml(buildVoiceResponse([]), 400);

  const publicBaseUrl = process.env.PUBLIC_BASE_URL;
  if (!publicBaseUrl) {
    console.error("PUBLIC_BASE_URL is not set");
    return xml(buildVoiceResponse([]), 500);
  }

  try {
    const body = await handleVoiceCallback(
      new SupabaseCallRepository(createAdminClient()),
      getVoiceExtractor(),
      cb,
      { step: params.get("step") },
      { publicBaseUrl, callbackToken: process.env.AT_CALLBACK_TOKEN! },
      () => new Date(),
      speechToTextOrNull(),
    );
    return xml(body);
  } catch (e) {
    console.error("voice callback failed", e);
    return xml(buildVoiceResponse([]), 500);
  }
}
