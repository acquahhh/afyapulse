import { z } from "zod";
import { normalisePhone } from "@/lib/patients/phone";
import { MIN_PASSWORD_LENGTH } from "./password";

export const STAFF_ROLES = ["healthcare_worker", "hospital_admin"] as const;

export const newStaffSchema = z.object({
  full_name: z.string().trim().min(2, "Enter their full name").max(120),
  email: z.email("Enter a valid email address").transform((e) => e.toLowerCase()),
  phone: z
    .string()
    .optional()
    .transform((v, ctx) => {
      if (!v?.trim()) return null;
      const phone = normalisePhone(v);
      if (!phone) {
        ctx.addIssue({ code: "custom", message: "Enter a valid phone number, e.g. 0788 123 456" });
        return z.NEVER;
      }
      return phone;
    }),
  role: z.enum(STAFF_ROLES, "Choose a role"),
  hospital_id: z.guid().optional(),
});

export const newPasswordSchema = z
  .object({
    current: z.string().min(1, "Enter your current password"),
    password: z.string().min(MIN_PASSWORD_LENGTH, `Use at least ${MIN_PASSWORD_LENGTH} characters`).max(72),
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, { message: "The two new passwords don't match", path: ["confirm"] })
  .refine((v) => v.password !== v.current, { message: "Choose a password different from the current one", path: ["password"] });
