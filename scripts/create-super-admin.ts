/**
 * Create the first super admin (needed once for a new, empty Supabase project).
 *   npm run admin:create -- you@example.com "Your Name"
 * Uses NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY from .env.local, so it works
 * against whichever Supabase (local or cloud) .env.local points at.
 * Prints a one-time temporary password; change it on the Account page after signing in.
 */
import { generateTempPassword } from "@/lib/staff/password";
import { createAdminClient } from "@/lib/supabase/admin";

const [email, ...nameParts] = process.argv.slice(2);
const fullName = nameParts.join(" ").trim();
if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || fullName.length < 2) {
  console.error('Usage: npm run admin:create -- you@example.com "Your Name"');
  process.exit(1);
}

const db = createAdminClient();
const password = generateTempPassword();
const created = await db.auth.admin.createUser({ email: email.toLowerCase(), password, email_confirm: true });
if (created.error || !created.data.user) {
  console.error(`Could not create the login: ${created.error?.message ?? "unknown error"}`);
  process.exit(1);
}

const { error } = await db.from("profiles").insert({
  id: created.data.user.id,
  role: "super_admin",
  hospital_id: null,
  full_name: fullName,
  email: email.toLowerCase(),
});
if (error) {
  await db.auth.admin.deleteUser(created.data.user.id);
  console.error(`Could not create the profile: ${error.message}`);
  process.exit(1);
}

console.log(`Super admin created for ${email.toLowerCase()} on ${process.env.NEXT_PUBLIC_SUPABASE_URL}`);
console.log(`Temporary password (shown once): ${password}`);
console.log("Sign in, then change it on the Account page.");
