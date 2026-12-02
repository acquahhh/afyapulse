import { ChangePasswordForm } from "@/components/staff-forms";
import { getCurrentProfile } from "@/lib/auth/session";
import { ROLE_LABEL } from "@/lib/auth/roles";

export default async function AccountPage() {
  const me = await getCurrentProfile();
  if (!me) return null;
  return (
    <div className="grid gap-6">
      <h1 className="text-2xl font-semibold">Account</h1>
      <p className="text-sm">
        {me.fullName} · {me.email} · {ROLE_LABEL[me.role]}
      </p>
      <ChangePasswordForm />
    </div>
  );
}
