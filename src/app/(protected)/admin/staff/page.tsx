import { AddStaffForm } from "@/components/staff-forms";
import { StaffTable, type StaffRow } from "@/components/staff-table";
import { requireRole } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

export default async function AdminStaffPage() {
  const me = await requireRole("super_admin");
  const supabase = await createClient();
  const [staff, hospitals] = await Promise.all([
    supabase
      .from("staff_overview")
      .select("id, full_name, email, role, hospital_id, is_active, active_patients")
      .order("is_active", { ascending: false })
      .order("full_name"),
    supabase.from("hospitals").select("id, name").order("name"),
  ]);
  const names = Object.fromEntries((hospitals.data ?? []).map((h) => [h.id as string, h.name as string]));

  return (
    <div className="grid gap-6">
      <h1 className="text-2xl font-semibold">All staff</h1>
      <AddStaffForm hospitals={(hospitals.data ?? []).map((h) => ({ value: h.id, label: h.name }))} />
      <StaffTable staff={(staff.data ?? []) as StaffRow[]} meId={me.id} hospitalNames={names} />
    </div>
  );
}
