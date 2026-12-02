import { z } from "zod";
import { normalisePhone } from "./phone";

export const CONSENT_METHODS = ["verbal_recorded", "written", "digital"] as const;

/** Server-side validation of the enrolment form. The database checks everything again. */
export const enrolmentSchema = z.object({
  full_name: z.string().trim().min(2, "Enter the patient's full name").max(120),
  phone: z
    .string()
    .transform((v, ctx) => {
      const phone = normalisePhone(v);
      if (!phone) {
        ctx.addIssue({ code: "custom", message: "Enter a valid phone number, e.g. 0788 123 456" });
        return z.NEVER;
      }
      return phone;
    }),
  preferred_language: z.string().min(2, "Choose a language"),
  medical_record_number: z.string().trim().max(50).optional(),
  date_of_birth: z
    .string()
    .optional()
    .refine((v) => !v || (/^\d{4}-\d{2}-\d{2}$/.test(v) && new Date(v) <= new Date()), "Date of birth can't be in the future"),
  sex: z.enum(["female", "male", "other", ""]).optional(),
  conditions: z.array(z.string()).min(1, "Choose at least one condition"),
  worker_id: z.guid("Choose a healthcare worker"),
  call_day: z.coerce.number().int().min(0).max(6),
  call_time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Choose a call time"),
  consent_method: z.enum(CONSENT_METHODS),
  consent_calls: z.literal(true, { error: "The patient must agree to the weekly calls" }),
  consent_recording: z.boolean(),
  next_appointment_local: z
    .string()
    .optional()
    .refine((v) => !v || /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v), "Choose a valid appointment date and time"),
});

export type Enrolment = z.infer<typeof enrolmentSchema>;

/** Read the HTML form into the shape the schema expects. */
export function enrolmentFromForm(form: FormData): unknown {
  const text = (k: string) => {
    const v = form.get(k);
    return typeof v === "string" ? v : undefined;
  };
  return {
    full_name: text("full_name") ?? "",
    phone: text("phone") ?? "",
    preferred_language: text("preferred_language") ?? "",
    medical_record_number: text("medical_record_number") || undefined,
    date_of_birth: text("date_of_birth") || undefined,
    sex: text("sex") ?? "",
    conditions: form.getAll("conditions").filter((v): v is string => typeof v === "string"),
    worker_id: text("worker_id") ?? "",
    call_day: text("call_day") ?? "",
    call_time: text("call_time") ?? "",
    consent_method: text("consent_method") ?? "",
    consent_calls: form.get("consent_calls") === "on",
    consent_recording: form.get("consent_recording") === "on",
    next_appointment_local: text("next_appointment_local") || undefined,
  };
}
