import { AddStaffForm } from "@/components/staff-forms";
import { StaffTable, type StaffRow } from "@/components/staff-table";
import { requireRole } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

export default async function HospitalStaffPage() {
  const me = await requireRole("hospital_admin");
  const supabase = await createClient();
  // RLS: only this hospital's staff.
  const { data } = await supabase
    .from("staff_overview")
    .select("id, full_name, email, role, hospital_id, is_active, active_patients")
    .order("is_active", { ascending: false })
    .order("full_name");

  return (
    <div className="grid gap-6">
      <h1 className="text-2xl font-semibold">Staff</h1>
      <AddStaffForm />
      <StaffTable staff={(data ?? []) as StaffRow[]} meId={me.id} />
    </div>
  );
}
