import { describe, expect, it } from "vitest";
import { decideAccess, safeNextPath } from "./roles";

describe("decideAccess", () => {
  it("sends signed-out users to login, remembering where they were going", () => {
    expect(decideAccess("/hospital/patients", false, null)).toEqual({
      type: "redirect",
      to: "/login?next=%2Fhospital%2Fpatients",
    });
    expect(decideAccess("/", false, null)).toEqual({ type: "redirect", to: "/login" });
  });

  it("lets each role into its own area only", () => {
    expect(decideAccess("/admin", true, "super_admin")).toEqual({ type: "allow" });
    expect(decideAccess("/hospital", true, "hospital_admin")).toEqual({ type: "allow" });
    expect(decideAccess("/worker/patients", true, "healthcare_worker")).toEqual({ type: "allow" });

    expect(decideAccess("/admin", true, "hospital_admin")).toEqual({ type: "redirect", to: "/unauthorized" });
    expect(decideAccess("/hospital", true, "healthcare_worker")).toEqual({ type: "redirect", to: "/unauthorized" });
    expect(decideAccess("/worker", true, "super_admin")).toEqual({ type: "redirect", to: "/unauthorized" });
  });

  it("does not treat look-alike prefixes as a role area", () => {
    expect(decideAccess("/administrator", true, "healthcare_worker")).toEqual({ type: "allow" });
  });

  it("blocks signed-in users that have no active profile", () => {
    expect(decideAccess("/worker", true, null)).toEqual({ type: "redirect", to: "/unauthorized" });
  });

  it("routes / and /login to the role's home when signed in", () => {
    expect(decideAccess("/", true, "hospital_admin")).toEqual({ type: "redirect", to: "/hospital" });
    expect(decideAccess("/login", true, "healthcare_worker")).toEqual({ type: "redirect", to: "/worker" });
    expect(decideAccess("/login", false, null)).toEqual({ type: "allow" });
  });
});

describe("safeNextPath", () => {
  it("rejects open redirects and other roles' areas", () => {
    expect(safeNextPath("https://evil.example", "healthcare_worker")).toBe("/worker");
    expect(safeNextPath("//evil.example", "healthcare_worker")).toBe("/worker");
    expect(safeNextPath("/admin", "healthcare_worker")).toBe("/worker");
    expect(safeNextPath("/worker/patients", "healthcare_worker")).toBe("/worker/patients");
    expect(safeNextPath(null, "super_admin")).toBe("/admin");
  });
});
