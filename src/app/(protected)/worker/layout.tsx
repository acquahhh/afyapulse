import { AppShell } from "@/components/app-shell";
import { requireRole } from "@/lib/auth/session";

export default async function Layout({ children }: { children: React.ReactNode }) {
  const profile = await requireRole("healthcare_worker");
  return <AppShell profile={profile}>{children}</AppShell>;
}
