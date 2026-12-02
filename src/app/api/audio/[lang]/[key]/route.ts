import type { NextRequest } from "next/server";
import { contentTypeFor, isSafeSegment } from "@/lib/recordings/files";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

/**
 * Serves a question's recorded prompt so Africa's Talking can play it during a call.
 * Public on purpose: prompts are the same for every patient and contain no personal data.
 */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ lang: string; key: string }> }) {
  const { lang, key } = await params;
  if (!isSafeSegment(lang, "lang") || !isSafeSegment(key, "key")) return new Response("not found", { status: 404 });

  const db = createAdminClient();
  const { data } = await db
    .from("question_templates")
    .select("audio_path")
    .eq("language_code", lang)
    .eq("question_key", key)
    .is("condition_code", null)
    .eq("is_active", true)
    .not("audio_path", "is", null)
    .limit(1)
    .maybeSingle();
  const path = (data as { audio_path: string } | null)?.audio_path;
  if (!path) return new Response("not found", { status: 404 });

  const file = await db.storage.from("prompt-audio").download(path);
  if (file.error || !file.data) return new Response("not found", { status: 404 });

  return new Response(await file.data.arrayBuffer(), {
    headers: {
      "Content-Type": contentTypeFor(path),
      "Cache-Control": "public, max-age=300",
    },
  });
}
