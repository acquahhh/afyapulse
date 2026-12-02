import { Button } from "@/components/ui/button";
import { signOut } from "@/app/(auth)/login/actions";
import { ROLE_LABEL } from "@/lib/auth/roles";
import type { StaffProfile } from "@/lib/auth/session";

export function AppShell({ profile, children }: { profile: StaffProfile; children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-muted/40">
      <header className="bg-background border-b">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3">
          <span className="font-semibold text-primary">AfyaPulse</span>
          <div className="flex items-center gap-3 text-sm">
            <span className="hidden sm:inline">
              {profile.fullName} · <span className="text-muted-foreground">{ROLE_LABEL[profile.role]}</span>
            </span>
            <form action={signOut}>
              <Button type="submit" variant="outline" size="sm">
                Sign out
              </Button>
            </form>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6">{children}</main>
    </div>
  );
}

export function StatCard({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="bg-background rounded-xl border p-4">
      <p className="text-muted-foreground text-sm">{label}</p>
      <p className="mt-1 text-3xl font-semibold" data-testid={`stat-${label.toLowerCase().replace(/\s+/g, "-")}`}>
        {value}
      </p>
    </div>
  );
}
