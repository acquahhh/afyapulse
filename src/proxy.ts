import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { decideAccess, isAppRole, type AppRole } from "@/lib/auth/roles";
import { getSupabasePublicEnv } from "@/lib/supabase/env";

/**
 * Runs before every page request:
 *  1. refreshes the Supabase session cookie,
 *  2. sends signed-out users to /login,
 *  3. keeps each role inside its own area.
 * The protected layouts re-check the role, and RLS guards the data itself.
 */
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  const { url, anonKey } = getSupabasePublicEnv();

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) response.cookies.set(name, value, options);
      },
    },
  });

  // getUser() verifies the token with Supabase Auth; do not trust getSession() here.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  let role: AppRole | null = null;
  if (user) {
    const { data } = await supabase.from("profiles").select("role").eq("id", user.id).eq("is_active", true).maybeSingle();
    role = isAppRole(data?.role) ? data.role : null;
  }

  const decision = decideAccess(request.nextUrl.pathname, Boolean(user), role);
  if (decision.type === "redirect") {
    const redirect = NextResponse.redirect(new URL(decision.to, request.url));
    // Keep any refreshed auth cookies.
    for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
    return redirect;
  }
  return response;
}

export const config = {
  // Everything except static files and images.
  matcher: ["/((?!api/cron|api/voice|api/audio|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
