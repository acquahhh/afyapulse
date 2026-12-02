import { describe, expect, it } from "vitest";
import { generateTempPassword } from "./password";
import { newPasswordSchema, newStaffSchema } from "./schema";

describe("generateTempPassword", () => {
  it("makes long, unambiguous, different passwords", () => {
    const a = generateTempPassword();
    expect(a).toMatch(/^[a-zA-Z2-9]{4}(-[a-zA-Z2-9]{4}){3}$/);
    expect(a).not.toMatch(/[01lIoO]/);
    expect(generateTempPassword()).not.toBe(a);
  });
});

describe("newStaffSchema", () => {
  it("normalises email and phone; phone is optional", () => {
    const r = newStaffSchema.parse({ full_name: "Eric N", email: "Eric@Example.RW", phone: "0788 111 222", role: "healthcare_worker" });
    expect(r.email).toBe("eric@example.rw");
    expect(r.phone).toBe("+250788111222");
    expect(newStaffSchema.parse({ full_name: "Eric N", email: "e@x.rw", phone: "", role: "healthcare_worker" }).phone).toBeNull();
  });

  it("never allows creating a super admin", () => {
    expect(newStaffSchema.safeParse({ full_name: "X Y", email: "x@y.rw", role: "super_admin" }).success).toBe(false);
  });
});

describe("newPasswordSchema", () => {
  it("checks length, confirmation and that it changed", () => {
    expect(newPasswordSchema.safeParse({ current: "old-pass-123", password: "short", confirm: "short" }).success).toBe(false);
    expect(newPasswordSchema.safeParse({ current: "old-pass-123", password: "new-pass-456", confirm: "new-pass-457" }).success).toBe(false);
    expect(newPasswordSchema.safeParse({ current: "same-pass-123", password: "same-pass-123", confirm: "same-pass-123" }).success).toBe(false);
    expect(newPasswordSchema.safeParse({ current: "old-pass-123", password: "new-pass-456", confirm: "new-pass-456" }).success).toBe(true);
  });
});
