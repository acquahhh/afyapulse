import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isAppRole, type AppRole } from "./roles";

export interface StaffProfile {
  id: string;
  role: AppRole;
  hospitalId: string | null;
  fullName: string;
  email: string | null;
}

/** The signed-in staff member's active profile, or null. Cached per request. */
export const getCurrentProfile = cache(async (): Promise<StaffProfile | null> => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data } = await supabase
    .from("profiles")
    .select("id, role, hospital_id, full_name, email")
    .eq("id", user.id)
    .eq("is_active", true)
    .maybeSingle();

  if (!data || !isAppRole(data.role)) return null;
  return {
    id: data.id as string,
    role: data.role,
    hospitalId: (data.hospital_id as string | null) ?? null,
    fullName: data.full_name as string,
    email: (data.email as string | null) ?? user.email ?? null,
  };
});

/** Use at the top of a protected layout/page. Redirects if the role does not match. */
export async function requireRole(role: AppRole): Promise<StaffProfile> {
  const profile = await getCurrentProfile();
  if (!profile) redirect("/login");
  if (profile.role !== role) redirect("/unauthorized");
  return profile;
}
