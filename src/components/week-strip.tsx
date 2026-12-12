import { cn } from "@/lib/utils";
import { WEEK_OUTCOME_LABEL, type WeekOutcome, type WeekResult } from "@/lib/calls/history";

const COLOR: Record<WeekOutcome, string> = {
  answered: "bg-primary",
  flagged: "bg-[var(--call-flagged)]",
  emergency: "bg-[var(--chip-emergency-fg)]",
  missed: "bg-background shadow-[inset_0_0_0_1.5px_var(--call-missed-line)]",
};

/** One small square per week: answered, flagged, emergency or no answer. */
export function WeekStrip({ weeks, slots = 8, large = false }: { weeks: WeekResult[]; slots?: number; large?: boolean }) {
  const empty = Math.max(0, slots - weeks.length);
  const summary = weeks.length
    ? weeks.map((w) => `Week ${w.cycleKey.split("-W")[1]}: ${WEEK_OUTCOME_LABEL[w.outcome]}`).join(", ")
    : "No calls yet";
  return (
    <span role="img" aria-label={summary} title={summary} className="inline-flex items-center gap-[3px]">
      {Array.from({ length: empty }, (_, i) => (
        <span key={`e${i}`} className={cn("bg-line-soft rounded-[3px]", large ? "h-6 w-3.5" : "h-[18px] w-2.5")} />
      ))}
      {weeks.map((w) => (
        <span key={w.cycleKey} className={cn("rounded-[3px]", large ? "h-6 w-3.5" : "h-[18px] w-2.5", COLOR[w.outcome])} />
      ))}
    </span>
  );
}

export function WeekStripLegend() {
  return (
    <span className="text-muted-foreground inline-flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
      {(Object.keys(COLOR) as WeekOutcome[]).map((k) => (
        <span key={k} className="inline-flex items-center gap-1.5">
          <span className={cn("h-3 w-2 rounded-[2px]", COLOR[k])} />
          {k === "answered" ? "Answered" : k === "flagged" ? "Flagged" : k === "emergency" ? "Emergency" : "No answer"}
        </span>
      ))}
    </span>
  );
}
