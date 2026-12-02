import { StaffActiveButton } from "@/components/staff-forms";
import { ROLE_LABEL, isAppRole } from "@/lib/auth/roles";

export interface StaffRow {
  id: string;
  full_name: string;
  email: string | null;
  role: string;
  hospital_id: string | null;
  is_active: boolean;
  active_patients: number;
}

export function StaffTable({ staff, meId, hospitalNames }: { staff: StaffRow[]; meId: string; hospitalNames?: Record<string, string> }) {
  return (
    <section className="bg-background overflow-x-auto rounded-xl border">
      <table className="w-full text-sm" data-testid="staff-table">
        <thead className="text-muted-foreground border-b text-left">
          <tr>
            <th className="px-4 py-2 font-medium">Name</th>
            {hospitalNames ? <th className="px-4 py-2 font-medium">Hospital</th> : null}
            <th className="px-4 py-2 font-medium">Role</th>
            <th className="px-4 py-2 font-medium">Patients</th>
            <th className="px-4 py-2 font-medium">Status</th>
            <th className="px-4 py-2" />
          </tr>
        </thead>
        <tbody className="divide-y">
          {staff.map((s) => (
            <tr key={s.id} className={s.is_active ? "" : "text-muted-foreground"}>
              <td className="px-4 py-2">
                <div className="font-medium">{s.full_name}</div>
                <div className="text-muted-foreground text-xs">{s.email}</div>
              </td>
              {hospitalNames ? <td className="px-4 py-2">{s.hospital_id ? hospitalNames[s.hospital_id] : "All"}</td> : null}
              <td className="px-4 py-2">{isAppRole(s.role) ? ROLE_LABEL[s.role] : s.role}</td>
              <td className="px-4 py-2">{s.role === "healthcare_worker" ? s.active_patients : "—"}</td>
              <td className="px-4 py-2">{s.is_active ? "Active" : "Deactivated"}</td>
              <td className="px-4 py-2 text-right">
                {s.id !== meId && s.role !== "super_admin" ? (
                  <StaffActiveButton staffId={s.id} active={s.is_active} name={s.full_name} />
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
