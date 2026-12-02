import { PatientDetail } from "@/components/patient-detail";
import { requireRole } from "@/lib/auth/session";

export default async function PatientPage({ params }: { params: Promise<{ id: string }> }) {
  await requireRole("hospital_admin");
  const { id } = await params;
  return <PatientDetail patientId={id} backHref="/hospital" canManage />;
}
