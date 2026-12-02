"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getCurrentProfile } from "@/lib/auth/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { generateTempPassword } from "./password";
import { newPasswordSchema, newStaffSchema } from "./schema";

export interface AddStaffState {
  error: string | null;
  fieldErrors: Record<string, string>;
  created: { name: string; email: string; tempPassword: string } | null;
  attempt: number;
}

const text = (fd: FormData, k: string) => {
  const v = fd.get(k);
  return typeof v === "string" ? v : undefined;
};

/**
 * Create a staff login + profile.
 * 1. The caller's role is checked here.
 * 2. The login is created with the service role (server only).
 * 3. The profile is inserted AS THE CALLER, so RLS decides whether it is allowed
 *    (own hospital only, never super admin). If RLS refuses, the login is deleted.
 */
export async function addStaff(prev: AddStaffState, fd: FormData): Promise<AddStaffState> {
  const fail = (error: string | null, fieldErrors: Record<string, string> = {}): AddStaffState => ({
    error, fieldErrors, created: null, attempt: prev.attempt + 1,
  });

  const me = await getCurrentProfile();
  if (!me || me.role === "healthcare_worker") return fail("Only admins can add staff.");

  const parsed = newStaffSchema.safeParse({
    full_name: text(fd, "full_name") ?? "",
    email: text(fd, "email") ?? "",
    phone: text(fd, "phone"),
    role: text(fd, "role") ?? "",
    hospital_id: text(fd, "hospital_id") || undefined,
  });
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const i of parsed.error.issues) fieldErrors[String(i.path[0])] ??= i.message;
    return fail("Please fix the highlighted fields.", fieldErrors);
  }
  const hospitalId = me.role === "hospital_admin" ? me.hospitalId : parsed.data.hospital_id;
  if (!hospitalId) return fail(null, { hospital_id: "Choose a hospital" });

  const admin = createAdminClient();
  const tempPassword = generateTempPassword();
  const { data: created, error: authError } = await admin.auth.admin.createUser({
    email: parsed.data.email,
    password: tempPassword,
    email_confirm: true,
  });
  if (authError || !created.user) {
    const exists = authError?.message.toLowerCase().includes("already");
    return fail(null, { email: exists ? "Someone already uses this email" : "Could not create the login. Try again." });
  }

  const supabase = await createClient();
  const { error: profileError } = await supabase.from("profiles").insert({
    id: created.user.id,
    role: parsed.data.role,
    hospital_id: hospitalId,
    full_name: parsed.data.full_name,
    email: parsed.data.email,
    phone: parsed.data.phone,
  });
  if (profileError) {
    await admin.auth.admin.deleteUser(created.user.id);
    return fail("You can't add staff to that hospital.");
  }

  revalidatePath("/hospital/staff");
  revalidatePath("/admin/staff");
  return {
    error: null,
    fieldErrors: {},
    created: { name: parsed.data.full_name, email: parsed.data.email, tempPassword },
    attempt: prev.attempt + 1,
  };
}

export interface SimpleState {
  error: string | null;
  done: string | null;
}

const activeSchema = z.object({ staffId: z.guid(), active: z.enum(["true", "false"]) });

/** Deactivate or reactivate a staff member. RLS + triggers decide if it's allowed. */
export async function setStaffActive(_prev: SimpleState, fd: FormData): Promise<SimpleState> {
  const parsed = activeSchema.safeParse({ staffId: fd.get("staffId"), active: fd.get("active") });
  if (!parsed.success) return { error: "Invalid request", done: null };
  const active = parsed.data.active === "true";

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("profiles")
    .update({ is_active: active })
    .eq("id", parsed.data.staffId)
    .select("id");
  if (error) {
    if (error.message.includes("reassign")) {
      return { error: `Reassign their ${error.hint ?? ""} patient(s) to another worker first.`.replace("  ", " "), done: null };
    }
    if (error.message.includes("own")) return { error: "You can't deactivate your own account.", done: null };
    return { error: "Could not save. Please try again.", done: null };
  }
  if (!data?.length) return { error: "You can't change this account.", done: null };

  // Block or restore the login itself (server only).
  await createAdminClient().auth.admin.updateUserById(parsed.data.staffId, { ban_duration: active ? "none" : "876000h" });

  revalidatePath("/hospital/staff");
  revalidatePath("/admin/staff");
  return { error: null, done: active ? "Reactivated." : "Deactivated. They can no longer sign in." };
}

const hospitalSchema = z.object({
  organization_id: z.guid("Choose an organisation"),
  name: z.string().trim().min(2, "Enter the hospital name").max(160),
  district: z.string().trim().max(80).optional(),
});

export async function addHospital(_prev: SimpleState, fd: FormData): Promise<SimpleState> {
  const parsed = hospitalSchema.safeParse({
    organization_id: fd.get("organization_id"),
    name: fd.get("name"),
    district: text(fd, "district") || undefined,
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input", done: null };

  const supabase = await createClient();
  const { error } = await supabase.from("hospitals").insert(parsed.data);
  if (error) {
    if (error.code === "23505") return { error: "A hospital with this name already exists.", done: null };
    return { error: "Only super admins can add hospitals.", done: null };
  }
  revalidatePath("/admin", "layout");
  return { error: null, done: `${parsed.data.name} added.` };
}

export async function changePassword(_prev: SimpleState, fd: FormData): Promise<SimpleState> {
  const parsed = newPasswordSchema.safeParse({ current: fd.get("current"), password: fd.get("password"), confirm: fd.get("confirm") });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input", done: null };

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user?.email) return { error: "Please sign in again.", done: null };

  // Confirm the current password before changing it.
  const check = await supabase.auth.signInWithPassword({ email: user.email, password: parsed.data.current });
  if (check.error) return { error: "Your current password is not correct.", done: null };

  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) return { error: "Could not change the password. Try a different one.", done: null };
  return { error: null, done: "Password changed." };
}
