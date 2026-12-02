"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { isAppRole, safeNextPath } from "@/lib/auth/roles";

const loginSchema = z.object({
  email: z.email("Enter a valid email address"),
  password: z.string().min(1, "Enter your password"),
  next: z.string().optional(),
});

export interface LoginState {
  error: string | null;
}

export async function signIn(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const parsed = loginSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
    next: formData.get("next") ?? undefined,
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input" };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email: parsed.data.email,
    password: parsed.data.password,
  });
  // A banned (deactivated) account only gets this message after a correct password.
  if (error?.code === "user_banned") {
    return { error: "Your account has been deactivated. Contact your hospital administrator." };
  }
  // Same message for wrong email or password, so accounts can't be probed.
  if (error || !data.user) return { error: "Incorrect email or password" };

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", data.user.id)
    .eq("is_active", true)
    .maybeSingle();

  if (!profile || !isAppRole(profile.role)) {
    await supabase.auth.signOut();
    return { error: "Your account is not active. Contact your hospital administrator." };
  }

  redirect(safeNextPath(parsed.data.next, profile.role));
}

export async function signOut(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
