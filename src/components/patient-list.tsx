export function PatientList({
  patients,
}: {
  patients: { id: string; full_name: string; preferred_language: string; status: string }[];
}) {
  return (
    <section className="bg-background rounded-xl border">
      <h2 className="border-b px-4 py-3 font-medium">Patients</h2>
      {patients.length === 0 ? (
        <p className="text-muted-foreground px-4 py-6 text-sm">No patients yet.</p>
      ) : (
        <ul className="divide-y" data-testid="patient-list">
          {patients.map((p) => (
            <li key={p.id} className="flex justify-between px-4 py-3">
              <span>{p.full_name}</span>
              <span className="text-muted-foreground text-sm uppercase">
                {p.preferred_language} · {p.status}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
