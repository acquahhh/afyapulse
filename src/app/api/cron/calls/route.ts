import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { runScheduler } from "@/lib/calls/scheduler";
import { getVoiceProviderMode } from "@/lib/telephony/mock";

export const dynamic = "force-dynamic";

function authorised(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 16) return false;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/**
 * Runs the weekly call scheduler. Called by a cron (GET) or manually (POST).
 * Requires `Authorization: Bearer $CRON_SECRET`.
 * POST {"ignoreSchedule": true} calls every consenting patient now; mock mode only.
 */
async function handle(request: NextRequest, ignoreSchedule: boolean) {
  if (!authorised(request)) return NextResponse.json({ error: "unauthorised" }, { status: 401 });
  if (ignoreSchedule && getVoiceProviderMode() !== "mock") {
    return NextResponse.json({ error: "ignoreSchedule is only allowed in mock mode" }, { status: 400 });
  }
  return NextResponse.json(await runScheduler({ ignoreSchedule }));
}

export async function GET(request: NextRequest) {
  return handle(request, false);
}

export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => ({}))) as { ignoreSchedule?: unknown };
  return handle(request, body.ignoreSchedule === true);
}
