/**
 * Which role may open which part of the app. Pure functions, used by the
 * proxy (every request) and by the protected layouts (server components).
 * Data access is still enforced separately by Postgres RLS.
 */

export const APP_ROLES = ["super_admin", "hospital_admin", "healthcare_worker"] as const;
export type AppRole = (typeof APP_ROLES)[number];

export function isAppRole(value: unknown): value is AppRole {
  return typeof value === "string" && (APP_ROLES as readonly string[]).includes(value);
}

/** Route prefix -> the only role allowed there. */
export const ROLE_HOME: Record<AppRole, string> = {
  super_admin: "/admin",
  hospital_admin: "/hospital",
  healthcare_worker: "/worker",
};

export const ROLE_LABEL: Record<AppRole, string> = {
  super_admin: "Super admin",
  hospital_admin: "Hospital admin",
  healthcare_worker: "Healthcare worker",
};

export const PUBLIC_PATHS = ["/login", "/unauthorized"] as const;

function matchesPrefix(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

export function isPublicPath(pathname: string): boolean {
  return PUBLIC_PATHS.some((p) => matchesPrefix(pathname, p));
}

/** The role a path requires, or null if it is not role-restricted. */
export function requiredRoleFor(pathname: string): AppRole | null {
  for (const role of APP_ROLES) {
    if (matchesPrefix(pathname, ROLE_HOME[role])) return role;
  }
  return null;
}

export type AccessDecision =
  | { type: "allow" }
  | { type: "redirect"; to: string };

/**
 * Decide what to do with a request.
 * `role` is null when signed out or when the user has no active profile.
 */
export function decideAccess(pathname: string, signedIn: boolean, role: AppRole | null): AccessDecision {
  if (isPublicPath(pathname)) {
    // Signed-in staff landing on /login go straight to their dashboard.
    if (pathname === "/login" && signedIn && role) return { type: "redirect", to: ROLE_HOME[role] };
    return { type: "allow" };
  }

  if (!signedIn) {
    const next = pathname === "/" ? "" : `?next=${encodeURIComponent(pathname)}`;
    return { type: "redirect", to: `/login${next}` };
  }

  if (!role) return { type: "redirect", to: "/unauthorized" };

  if (pathname === "/") return { type: "redirect", to: ROLE_HOME[role] };

  const required = requiredRoleFor(pathname);
  if (required && required !== role) return { type: "redirect", to: "/unauthorized" };

  return { type: "allow" };
}

/** Only allow same-site relative redirects after login (no open redirects). */
export function safeNextPath(next: string | null | undefined, role: AppRole): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.includes("\\")) return ROLE_HOME[role];
  const required = requiredRoleFor(next);
  if (required && required !== role) return ROLE_HOME[role];
  return next;
}
