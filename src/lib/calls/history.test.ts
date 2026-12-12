import { describe, expect, it } from "vitest";
import { isoWeekKey, weeklyOutcomes, type CallForHistory } from "./history";

const call = (cycle_key: string, status: string, priority: string | null = null, scheduled_for = `${cycle_key}T08`): CallForHistory => ({
  cycle_key,
  status,
  priority,
  scheduled_for,
});

describe("weeklyOutcomes", () => {
  it("maps each finished call to an outcome, oldest week first", () => {
    const result = weeklyOutcomes([
      call("2026-W50", "completed", "emergency"),
      call("2026-W48", "completed", "routine"),
      call("2026-W49", "completed", "urgent"),
      call("2026-W47", "no_answer"),
    ]);
    expect(result).toEqual([
      { cycleKey: "2026-W47", outcome: "missed" },
      { cycleKey: "2026-W48", outcome: "answered" },
      { cycleKey: "2026-W49", outcome: "flagged" },
      { cycleKey: "2026-W50", outcome: "emergency" },
    ]);
  });

  it("prefers an answered retry over a missed attempt in the same week", () => {
    expect(
      weeklyOutcomes([call("2026-W50", "no_answer", null, "2026-12-07T08"), call("2026-W50", "completed", "follow_up", "2026-12-07T10")]),
    ).toEqual([{ cycleKey: "2026-W50", outcome: "flagged" }]);
    expect(
      weeklyOutcomes([call("2026-W50", "completed", "routine", "2026-12-07T08"), call("2026-W50", "busy", null, "2026-12-07T10")]),
    ).toEqual([{ cycleKey: "2026-W50", outcome: "answered" }]);
  });

  it("skips calls that have not finished and keeps only the newest weeks", () => {
    const calls = [call("2026-W51", "scheduled"), call("2026-W50", "in_progress")];
    for (let w = 40; w < 50; w++) calls.push(call(`2026-W${w}`, "completed", null));
    const result = weeklyOutcomes(calls, 8);
    expect(result).toHaveLength(8);
    expect(result[0]!.cycleKey).toBe("2026-W42");
    expect(result.at(-1)!.cycleKey).toBe("2026-W49");
  });
});

describe("isoWeekKey", () => {
  it("matches Postgres IYYY-\"W\"IW, including year edges", () => {
    expect(isoWeekKey(new Date("2026-12-12T10:00:00Z"), "Africa/Kigali")).toBe("2026-W50");
    expect(isoWeekKey(new Date("2027-01-01T10:00:00Z"), "Africa/Kigali")).toBe("2026-W53");
    expect(isoWeekKey(new Date("2026-01-05T10:00:00Z"), "Africa/Kigali")).toBe("2026-W02");
    // 23:30 UTC on Sunday is already Monday in Kigali.
    expect(isoWeekKey(new Date("2026-12-13T23:30:00Z"), "Africa/Kigali")).toBe("2026-W51");
  });
});
