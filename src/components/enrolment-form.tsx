"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/select";
import { enrolPatient, type EnrolState } from "@/lib/patients/actions";

export interface Option {
  value: string;
  label: string;
}

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function Field({ name, label, error, children, hint }: { name: string; label: string; error?: string | undefined; hint?: string; children: React.ReactNode }) {
  return (
    <div className="grid content-start gap-1.5">
      <Label htmlFor={name}>{label}</Label>
      {children}
      {hint && !error ? <p className="text-muted-foreground text-xs">{hint}</p> : null}
      {error ? (
        <p className="text-destructive text-xs" id={`${name}-error`}>
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function EnrolmentForm({ languages, conditions, workers }: { languages: Option[]; conditions: Option[]; workers: Option[] }) {
  const [state, action, pending] = useActionState<EnrolState, FormData>(enrolPatient, {
    error: null, fieldErrors: {}, values: {}, attempt: 0,
  });
  const v = state.values;
  const e = state.fieldErrors;
  const str = (k: string, fallback = "") => (typeof v[k] === "string" ? (v[k] as string) : fallback);
  const invalid = (k: string) => (e[k] ? { "aria-invalid": true, "aria-describedby": `${k}-error` } : {});

  return (
    // key: remount with the echoed values after a failed submit
    <form key={state.attempt} action={action} className="grid gap-6" noValidate>
      <fieldset className="bg-background grid gap-4 rounded-xl border p-4 sm:grid-cols-2">
        <legend className="px-1 font-medium">Patient</legend>
        <Field name="full_name" label="Full name" error={e.full_name}>
          <Input id="full_name" name="full_name" defaultValue={str("full_name")} required {...invalid("full_name")} />
        </Field>
        <Field name="phone" label="Phone number" error={e.phone} hint="The number we will call, e.g. 0788 123 456">
          <Input id="phone" name="phone" type="tel" inputMode="tel" defaultValue={str("phone")} required {...invalid("phone")} />
        </Field>
        <Field name="preferred_language" label="Call language" error={e.preferred_language}>
          <NativeSelect id="preferred_language" name="preferred_language" defaultValue={str("preferred_language", languages[0]?.value ?? "")}>
            {languages.map((l) => (
              <option key={l.value} value={l.value}>{l.label}</option>
            ))}
          </NativeSelect>
        </Field>
        <Field name="medical_record_number" label="Medical record number (optional)" error={e.medical_record_number}>
          <Input id="medical_record_number" name="medical_record_number" defaultValue={str("medical_record_number")} {...invalid("medical_record_number")} />
        </Field>
        <Field name="date_of_birth" label="Date of birth (optional)" error={e.date_of_birth}>
          <Input id="date_of_birth" name="date_of_birth" type="date" defaultValue={str("date_of_birth")} {...invalid("date_of_birth")} />
        </Field>
        <Field name="sex" label="Sex (optional)">
          <NativeSelect id="sex" name="sex" defaultValue={str("sex")}>
            <option value="">Not recorded</option>
            <option value="female">Female</option>
            <option value="male">Male</option>
            <option value="other">Other</option>
          </NativeSelect>
        </Field>
        <div className="grid gap-1.5 sm:col-span-2">
          <span className="text-sm font-medium">Conditions</span>
          <div className="flex flex-wrap gap-4">
            {conditions.map((c) => (
              <label key={c.value} className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="conditions" value={c.value}
                  defaultChecked={Array.isArray(v.conditions) && v.conditions.includes(c.value)} />
                {c.label}
              </label>
            ))}
          </div>
          {e.conditions ? <p className="text-destructive text-xs">{e.conditions}</p> : null}
        </div>
      </fieldset>

      <fieldset className="bg-background grid gap-4 rounded-xl border p-4 sm:grid-cols-3">
        <legend className="px-1 font-medium">Care</legend>
        <Field name="worker_id" label="Healthcare worker" error={e.worker_id}>
          <NativeSelect id="worker_id" name="worker_id" defaultValue={str("worker_id")} {...invalid("worker_id")}>
            <option value="">Choose…</option>
            {workers.map((w) => (
              <option key={w.value} value={w.value}>{w.label}</option>
            ))}
          </NativeSelect>
        </Field>
        <Field name="call_day" label="Weekly call day" error={e.call_day}>
          <NativeSelect id="call_day" name="call_day" defaultValue={str("call_day", "2")}>
            {DAYS.map((d, i) => (
              <option key={d} value={i}>{d}</option>
            ))}
          </NativeSelect>
        </Field>
        <Field name="call_time" label="Call time (hospital time)" error={e.call_time}>
          <Input id="call_time" name="call_time" type="time" defaultValue={str("call_time", "10:00")} {...invalid("call_time")} />
        </Field>
        <Field name="next_appointment_local" label="Next appointment (optional)" error={e.next_appointment_local}>
          <Input id="next_appointment_local" name="next_appointment_local" type="datetime-local" defaultValue={str("next_appointment_local")} />
        </Field>
      </fieldset>

      <fieldset className="bg-background grid gap-3 rounded-xl border p-4">
        <legend className="px-1 font-medium">Consent</legend>
        <p className="text-muted-foreground text-sm">
          Explain to the patient: AfyaPulse will call them every week with a few questions about their medicine and appointments.
          Their answers are read by a computer system (including an AI service) and sent to their health workers.
          The AI never gives medical advice. They can stop the calls at any time.
        </p>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" name="consent_calls" className="mt-0.5" defaultChecked={v.consent_calls === true} />
          <span>The patient agreed to weekly automated check-in calls, and to their answers being processed by the system and shared with their care team.</span>
        </label>
        {e.consent_calls ? <p className="text-destructive text-xs">{e.consent_calls}</p> : null}
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" name="consent_recording" className="mt-0.5" defaultChecked={v.consent_recording === true} />
          <span>The patient also agreed to the calls being recorded (optional).</span>
        </label>
        <Field name="consent_method" label="How was consent given?" error={e.consent_method}>
          <NativeSelect id="consent_method" name="consent_method" defaultValue={str("consent_method", "verbal_recorded")} className="sm:max-w-xs">
            <option value="verbal_recorded">Spoken, noted by staff</option>
            <option value="written">Signed form</option>
            <option value="digital">Digital</option>
          </NativeSelect>
        </Field>
      </fieldset>

      {state.error ? <p role="status" className="text-destructive text-sm">{state.error}</p> : null}
      <div>
        <Button type="submit" disabled={pending}>{pending ? "Enrolling…" : "Enrol patient"}</Button>
      </div>
    </form>
  );
}
