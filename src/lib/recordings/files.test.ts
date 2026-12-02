import { describe, expect, it } from "vitest";
import { contentTypeFor, isSafeSegment, recordingExtension, recordingHints, recordingPath } from "./files";

describe("recording files", () => {
  it("accepts only mp3 and wav", () => {
    expect(recordingExtension("Intro.MP3")).toBe("mp3");
    expect(recordingExtension("intro.wav")).toBe("wav");
    expect(recordingExtension("intro.m4a")).toBeNull();
    expect(recordingExtension("intro")).toBeNull();
  });

  it("builds paths the database accepts and serves the right type", () => {
    const p = recordingPath("rw", "med_supply", "mp3", 123);
    expect(p).toBe("rw/med_supply/med_supply-123.mp3");
    expect(p).toMatch(/^[a-z]{2,3}\/[a-z_]+\/[A-Za-z0-9._-]+\.(mp3|wav)$/);
    expect(contentTypeFor(p)).toBe("audio/mpeg");
  });

  it("rejects unsafe URL segments", () => {
    expect(isSafeSegment("rw", "lang")).toBe(true);
    expect(isSafeSegment("../x", "lang")).toBe(false);
    expect(isSafeSegment("appointment_barrier", "key")).toBe(true);
    expect(isSafeSegment("a/b", "key")).toBe(false);
  });

  it("explains how to record prompts that contain placeholders", () => {
    expect(recordingHints("Your appointment is on {appointment_date}.")[0]).toContain("your next appointment");
    expect(recordingHints("Press 1.")).toEqual([]);
  });
});
