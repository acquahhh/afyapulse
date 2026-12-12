import { isoWeekKey, type CallForHistory } from "@/lib/calls/history";

/** "Week 50 · Sat 12 Dec" in the hospital's time zone. */
export function weekLine(now: Date, timeZone: string) {
  const week = isoWeekKey(now, timeZone).split("-W")[1];
  const day = new Intl.DateTimeFormat("en-GB", { timeZone, weekday: "short", day: "numeric", month: "short" }).format(now);
  return `Week ${Number(week)} · ${day}`;
}

/** How many patients answered this week's check-in call, out of those who were called. */
export function answeredThisWeek(calls: Map<string, CallForHistory[]>, now: Date, timeZone: string) {
  const week = isoWeekKey(now, timeZone);
  let called = 0;
  let answered = 0;
  for (const list of calls.values()) {
    const thisWeek = list.filter((c) => c.cycle_key === week);
    if (thisWeek.length === 0) continue;
    called += 1;
    if (thisWeek.some((c) => c.status === "completed")) answered += 1;
  }
  return { called, answered };
}
