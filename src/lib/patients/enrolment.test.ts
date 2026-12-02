import { describe, expect, it } from "vitest";
import { enrolmentFromForm, enrolmentSchema } from "./enrolment";
import { normalisePhone } from "./phone";

describe("normalisePhone", () => {
  it("accepts common Rwandan formats", () => {
    expect(normalisePhone("0788 123 456")).toBe("+250788123456");
    expect(normalisePhone("250788123456")).toBe("+250788123456");
    expect(normalisePhone("+250-788-123-456")).toBe("+250788123456");
    expect(normalisePhone("00250788123456")).toBe("+250788123456");
  });

  it("accepts other countries in international format", () => {
    expect(normalisePhone("+254 712 345678")).toBe("+254712345678");
  });

  it("rejects numbers that can't be right", () => {
    expect(normalisePhone("12345")).toBeNull();
    expect(normalisePhone("0788 123")).toBeNull();
    expect(normalisePhone("+250 252 123 456")).toBeNull(); // not a mobile
    expect(normalisePhone("hello")).toBeNull();
  });
});

describe("enrolment form", () => {
  const form = (overrides: Record<string, string | string[] | null> = {}) => {
    const values: Record<string, string | string[] | null> = {
      full_name: "Aline Uwera",
      phone: "0788 555 001",
      preferred_language: "rw",
      conditions: ["hypertension"],
      worker_id: "c0000000-0000-0000-0000-000000000004",
      call_day: "2",
      call_time: "10:00",
      consent_method: "verbal_recorded",
      consent_calls: "on",
      ...overrides,
    };
    const fd = new FormData();
    for (const [k, v] of Object.entries(values)) {
      if (v === null) continue;
      for (const item of Array.isArray(v) ? v : [v]) fd.append(k, item);
    }
    return enrolmentSchema.safeParse(enrolmentFromForm(fd));
  };

  it("accepts a complete form and normalises the phone", () => {
    const r = form();
    expect(r.success).toBe(true);
    expect(r.success && r.data.phone).toBe("+250788555001");
    expect(r.success && r.data.consent_recording).toBe(false);
  });

  it("requires call consent, a condition and a valid phone", () => {
    expect(form({ consent_calls: null }).success).toBe(false);
    expect(form({ conditions: [] }).success).toBe(false);
    expect(form({ phone: "123" }).success).toBe(false);
  });
});
