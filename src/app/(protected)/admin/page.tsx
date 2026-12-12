import { PageHeader, StatCard, StatStrip } from "@/components/app-shell";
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
      <PageHeader eyebrow="All hospitals" title="Platform overview" />
      <StatStrip>
        <StatCard label="Hospitals" value={hospitals.data?.length ?? 0} />
        <StatCard label="Patients" value={patients.count ?? 0} />
        <StatCard label="Staff" value={staff.count ?? 0} />
      </StatStrip>
      <AddHospitalForm organizations={(orgs.data ?? []).map((o) => ({ value: o.id, label: o.name }))} />
      <section className="panel">
        <h2 className="border-b px-5 py-4 text-base font-semibold">Hospitals</h2>
        <ul className="divide-line-soft divide-y">
          {(hospitals.data ?? []).map((h) => (
            <li key={h.id} className="flex flex-wrap items-baseline justify-between gap-2 px-5 py-3">
              <span className="font-medium">{h.name}</span> <span className="meta">{h.district}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
