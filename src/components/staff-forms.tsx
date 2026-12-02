"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/select";
import { addHospital, addStaff, changePassword, setStaffActive, type AddStaffState, type SimpleState } from "@/lib/staff/actions";

const simple: SimpleState = { error: null, done: null };

function Note({ state }: { state: SimpleState }) {
  if (state.error) return <p className="text-destructive text-sm">{state.error}</p>;
  if (state.done) return <p className="text-sm text-emerald-700">{state.done}</p>;
  return null;
}

export function AddStaffForm({ hospitals }: { hospitals?: { value: string; label: string }[] }) {
  const [state, action, pending] = useActionState<AddStaffState, FormData>(addStaff, {
    error: null, fieldErrors: {}, created: null, attempt: 0,
  });
  const e = state.fieldErrors;
  const err = (k: string) => (e[k] ? <p className="text-destructive text-xs">{e[k]}</p> : null);

  return (
    <div className="bg-background grid gap-4 rounded-xl border p-4">
      <h2 className="font-medium">Add a staff member</h2>
      {state.created ? (
        <div className="grid gap-1 rounded-md border border-emerald-300 bg-emerald-50 p-3 text-sm" data-testid="temp-password">
          <p>
            <strong>{state.created.name}</strong> can now sign in with <strong>{state.created.email}</strong> and this temporary password:
          </p>
          <code className="w-fit rounded bg-white px-2 py-1 text-base select-all">{state.created.tempPassword}</code>
          <p className="text-muted-foreground">
            Give it to them in person or by phone. It is shown only once. They should change it under “Account” after signing in.
          </p>
        </div>
      ) : null}
      <form key={state.attempt} action={action} className="grid gap-3 sm:grid-cols-2" noValidate>
        <div className="grid content-start gap-1.5">
          <Label htmlFor="staff_name">Full name</Label>
          <Input id="staff_name" name="full_name" required />
          {err("full_name")}
        </div>
        <div className="grid content-start gap-1.5">
          <Label htmlFor="staff_email">Email (used to sign in)</Label>
          <Input id="staff_email" name="email" type="email" required />
          {err("email")}
        </div>
        <div className="grid content-start gap-1.5">
          <Label htmlFor="staff_phone">Phone (optional)</Label>
          <Input id="staff_phone" name="phone" type="tel" />
          {err("phone")}
        </div>
        <div className="grid content-start gap-1.5">
          <Label htmlFor="staff_role">Role</Label>
          <NativeSelect id="staff_role" name="role" defaultValue="healthcare_worker">
            <option value="healthcare_worker">Healthcare worker</option>
            <option value="hospital_admin">Hospital admin</option>
          </NativeSelect>
          {err("role")}
        </div>
        {hospitals ? (
          <div className="grid content-start gap-1.5">
            <Label htmlFor="staff_hospital">Hospital</Label>
            <NativeSelect id="staff_hospital" name="hospital_id" defaultValue="">
              <option value="">Choose…</option>
              {hospitals.map((h) => (
                <option key={h.value} value={h.value}>{h.label}</option>
              ))}
            </NativeSelect>
            {err("hospital_id")}
          </div>
        ) : null}
        <div className="sm:col-span-2">
          {state.error ? <p className="text-destructive mb-2 text-sm">{state.error}</p> : null}
          <Button type="submit" disabled={pending}>{pending ? "Adding…" : "Add staff member"}</Button>
        </div>
      </form>
    </div>
  );
}

export function StaffActiveButton({ staffId, active, name }: { staffId: string; active: boolean; name: string }) {
  const [state, action, pending] = useActionState(setStaffActive, simple);
  return (
    <form
      action={action}
      onSubmit={(ev) => {
        if (active && !window.confirm(`Deactivate ${name}? They will no longer be able to sign in.`)) ev.preventDefault();
      }}
      className="grid justify-items-end gap-1"
    >
      <input type="hidden" name="staffId" value={staffId} />
      <input type="hidden" name="active" value={active ? "false" : "true"} />
      <Button type="submit" size="sm" variant={active ? "ghost" : "outline"} className={active ? "text-destructive" : ""} disabled={pending}>
        {active ? "Deactivate" : "Reactivate"}
      </Button>
      <Note state={state} />
    </form>
  );
}

export function AddHospitalForm({ organizations }: { organizations: { value: string; label: string }[] }) {
  const [state, action, pending] = useActionState(addHospital, simple);
  return (
    <form action={action} className="bg-background grid gap-3 rounded-xl border p-4 sm:grid-cols-3">
      <h2 className="font-medium sm:col-span-3">Add a hospital</h2>
      <div className="grid content-start gap-1.5">
        <Label htmlFor="h_name">Hospital name</Label>
        <Input id="h_name" name="name" required />
      </div>
      <div className="grid content-start gap-1.5">
        <Label htmlFor="h_district">District (optional)</Label>
        <Input id="h_district" name="district" />
      </div>
      <div className="grid content-start gap-1.5">
        <Label htmlFor="h_org">Organisation</Label>
        <NativeSelect id="h_org" name="organization_id" defaultValue={organizations[0]?.value ?? ""}>
          {organizations.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </NativeSelect>
      </div>
      <div className="grid gap-2 sm:col-span-3">
        <Note state={state} />
        <div>
          <Button type="submit" disabled={pending}>Add hospital</Button>
        </div>
      </div>
    </form>
  );
}

export function ChangePasswordForm() {
  const [state, action, pending] = useActionState(changePassword, simple);
  return (
    <form action={action} className="bg-background grid max-w-md gap-3 rounded-xl border p-4">
      <h2 className="font-medium">Change password</h2>
      <div className="grid gap-1.5">
        <Label htmlFor="current">Current password</Label>
        <Input id="current" name="current" type="password" autoComplete="current-password" required />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="password">New password (at least 10 characters)</Label>
        <Input id="password" name="password" type="password" autoComplete="new-password" required />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="confirm">New password again</Label>
        <Input id="confirm" name="confirm" type="password" autoComplete="new-password" required />
      </div>
      <Note state={state} />
      <div>
        <Button type="submit" disabled={pending}>Change password</Button>
      </div>
    </form>
  );
}
