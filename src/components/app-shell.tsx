import Link from "next/link";
import { Button } from "@/components/ui/button";
import { BrandLockup } from "@/components/brand";
import { SideNav, type NavItem } from "@/components/side-nav";
import { signOut } from "@/app/(auth)/login/actions";
import { ROLE_HOME, ROLE_LABEL, type AppRole } from "@/lib/auth/roles";
import type { StaffProfile } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

const NAV: Record<AppRole, NavItem[]> = {
  super_admin: [
    { href: "/admin", label: "Overview", exact: true },
    { href: "/admin/staff", label: "Staff" },
    { href: "/admin/recordings", label: "Recordings" },
  ],
  hospital_admin: [
    { href: "/hospital", label: "Today", exact: true },
    { href: "/hospital/staff", label: "Staff" },
  ],
  healthcare_worker: [{ href: "/worker", label: "Today", exact: true }],
};

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]!.toUpperCase())
    .join("");
}

export async function AppShell({ profile, children }: { profile: StaffProfile; children: React.ReactNode }) {
  let hospitalName: string | null = null;
  if (profile.hospitalId) {
    const supabase = await createClient();
    const { data } = await supabase.from("hospitals").select("name").eq("id", profile.hospitalId).maybeSingle();
    hospitalName = (data?.name as string | undefined) ?? null;
  }
  const items: NavItem[] = [...NAV[profile.role], { href: "/account", label: "Account" }];

  return (
    <div className="bg-ground min-h-screen lg:grid lg:grid-cols-[248px_1fr]">
      <aside className="bg-background flex flex-col gap-3 border-b px-4 py-3 lg:sticky lg:top-0 lg:h-screen lg:gap-6 lg:border-r lg:border-b-0 lg:px-4 lg:py-6">
        <div className="flex items-center justify-between gap-3 lg:block">
          <Link href={ROLE_HOME[profile.role]} aria-label="AfyaPulse Check home" className="lg:px-2">
            <BrandLockup size={30} />
          </Link>
          {hospitalName ? (
            <p className="text-muted-foreground truncate text-xs lg:mt-4 lg:px-2" title={hospitalName}>
              {hospitalName}
            </p>
          ) : null}
        </div>
        <SideNav items={items} />
        <div className="flex items-center gap-3 border-t pt-3 lg:mt-auto lg:px-1 lg:pt-4">
          <span
            aria-hidden
            className="bg-secondary text-secondary-foreground grid size-9 shrink-0 place-items-center rounded-full text-xs font-semibold"
          >
            {initials(profile.fullName)}
          </span>
          <span className="min-w-0 flex-1 text-sm leading-tight">
            <span className="block truncate font-medium">{profile.fullName}</span>
            <span className="text-muted-foreground block truncate text-xs">{ROLE_LABEL[profile.role]}</span>
          </span>
          <form action={signOut}>
            <Button type="submit" variant="outline" size="sm">
              Sign out
            </Button>
          </form>
        </div>
      </aside>
      <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:px-10 lg:py-8">{children}</main>
    </div>
  );
}

/** A page header: small mono date line, then the page title. */
export function PageHeader({
  eyebrow,
  title,
  children,
}: {
  eyebrow?: string;
  title: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="grid gap-1.5">
        {eyebrow ? <p className="meta">{eyebrow}</p> : null}
        <h1 className="text-[26px] leading-tight font-semibold tracking-[-0.015em]">{title}</h1>
      </div>
      {children ? <div className="flex flex-wrap gap-2">{children}</div> : null}
    </div>
  );
}

/** Joined row of headline numbers. */
export function StatStrip({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        "bg-border grid grid-cols-2 gap-px overflow-hidden rounded-xl border sm:grid-cols-[repeat(auto-fit,minmax(180px,1fr))]",
        className,
      )}
    >
      {children}
    </div>
  );
}

export function StatCard({ label, value, note }: { label: string; value: number | string; note?: string }) {
  return (
    <div className="bg-background px-5 py-4">
      <p className="text-muted-foreground text-[13px]">{label}</p>
      <p className="mt-1.5 font-mono text-[28px] leading-none font-medium tabular-nums" data-testid={`stat-${label.toLowerCase().replace(/\s+/g, "-")}`}>
        {value}
      </p>
      {note ? <p className="meta mt-2 normal-case tracking-normal">{note}</p> : null}
    </div>
  );
}
