import { StatCard } from "@/components/app-shell";
import { AddHospitalForm } from "@/components/staff-forms";
import { requireRole } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

export default async function AdminDashboard() {
  await requireRole("super_admin");
  const supabase = await createClient();
  const [hospitals, patients, staff, orgs] = await Promise.all([
    supabase.from("hospitals").select("id, name, district").order("name"),
    supabase.from("patients").select("*", { count: "exact", head: true }),
    supabase.from("profiles").select("*", { count: "exact", head: true }),
    supabase.from("organizations").select("id, name").order("name"),
  ]);

  return (
    <div className="grid gap-6">
      <h1 className="text-2xl font-semibold">Platform overview</h1>
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Hospitals" value={hospitals.data?.length ?? 0} />
        <StatCard label="Patients" value={patients.count ?? 0} />
        <StatCard label="Staff" value={staff.count ?? 0} />
      </div>
      <AddHospitalForm organizations={(orgs.data ?? []).map((o) => ({ value: o.id, label: o.name }))} />
      <section className="bg-background rounded-xl border">
        <h2 className="border-b px-4 py-3 font-medium">Hospitals</h2>
        <ul className="divide-y">
          {(hospitals.data ?? []).map((h) => (
            <li key={h.id} className="px-4 py-3">
              {h.name} <span className="text-muted-foreground text-sm">{h.district}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
