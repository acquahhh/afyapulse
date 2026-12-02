import Link from "next/link";

export function PatientList({
  patients,
  basePath,
}: {
  patients: { id: string; full_name: string; preferred_language: string; status: string }[];
  basePath: string;
}) {
  return (
    <section className="bg-background rounded-xl border">
      <h2 className="border-b px-4 py-3 font-medium">Patients</h2>
      {patients.length === 0 ? (
        <p className="text-muted-foreground px-4 py-6 text-sm">No patients yet.</p>
      ) : (
        <ul className="divide-y" data-testid="patient-list">
          {patients.map((p) => (
            <li key={p.id}>
              <Link href={`${basePath}/patients/${p.id}`} className="hover:bg-muted/50 flex justify-between px-4 py-3">
                <span>{p.full_name}</span>
                <span className="text-muted-foreground text-sm uppercase">
                  {p.preferred_language} · {p.status}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
