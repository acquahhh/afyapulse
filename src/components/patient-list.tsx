import Link from "next/link";
import { WeekStrip, WeekStripLegend } from "@/components/week-strip";
import type { WeekResult } from "@/lib/calls/history";

const LANGUAGE: Record<string, string> = { en: "English", rw: "Kinyarwanda" };

export function PatientList({
  patients,
  basePath,
  history,
}: {
  patients: { id: string; full_name: string; preferred_language: string; status: string }[];
  basePath: string;
  history?: Map<string, WeekResult[]>;
}) {
  return (
    <section className="panel">
      <header className="flex flex-wrap items-baseline justify-between gap-3 border-b px-5 py-4">
        <h2 className="text-base font-semibold">Patients</h2>
        {history ? <WeekStripLegend /> : null}
      </header>
      {patients.length === 0 ? (
        <p className="text-muted-foreground px-5 py-8 text-sm">No patients yet.</p>
      ) : (
        <>
          <div className="meta hidden grid-cols-[1fr_140px_auto] gap-4 border-b px-5 py-2.5 sm:grid" aria-hidden>
            <span>Patient</span>
            <span>Language</span>
            <span className="w-[104px]">Last 8 weekly calls</span>
          </div>
          <ul className="divide-line-soft divide-y" data-testid="patient-list">
            {patients.map((p) => (
              <li key={p.id}>
                <Link
                  href={`${basePath}/patients/${p.id}`}
                  className="hover:bg-ground grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 px-5 py-3 transition-colors sm:grid-cols-[1fr_140px_auto]"
                >
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{p.full_name}</span>
                    {p.status !== "active" ? <span className="text-muted-foreground text-xs capitalize">{p.status.replaceAll("_", " ")}</span> : null}
                  </span>
                  <span className="text-ink-2 hidden text-sm sm:block">{LANGUAGE[p.preferred_language] ?? p.preferred_language.toUpperCase()}</span>
                  <span className="w-[104px]">
                    <WeekStrip weeks={history?.get(p.id) ?? []} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
