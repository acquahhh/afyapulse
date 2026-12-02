"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/select";
import { reassignPatient, withdrawConsent, type SimpleState } from "@/lib/patients/actions";

const initial: SimpleState = { error: null, done: null };

function Feedback({ state }: { state: SimpleState }) {
  if (state.error) return <p className="text-destructive text-xs">{state.error}</p>;
  if (state.done) return <p className="text-xs text-emerald-700">{state.done}</p>;
  return null;
}

export function ReassignForm({ patientId, currentWorkerId, workers }: {
  patientId: string;
  currentWorkerId: string | null;
  workers: { id: string; full_name: string }[];
}) {
  const [state, action, pending] = useActionState(reassignPatient, initial);
  return (
    <form action={action} className="grid gap-1.5">
      <input type="hidden" name="patientId" value={patientId} />
      <div className="flex gap-2">
        <NativeSelect name="workerId" aria-label="Assign to worker" defaultValue={currentWorkerId ?? ""} className="max-w-xs">
          {workers.map((w) => (
            <option key={w.id} value={w.id}>{w.full_name}</option>
          ))}
        </NativeSelect>
        <Button type="submit" variant="outline" size="sm" className="h-9" disabled={pending}>Reassign</Button>
      </div>
      <Feedback state={state} />
    </form>
  );
}

export function WithdrawConsentButton({ patientId, consentType, label }: { patientId: string; consentType: string; label: string }) {
  const [state, action, pending] = useActionState(withdrawConsent, initial);
  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (!window.confirm(`Record that the patient withdrew consent: ${label}?`)) e.preventDefault();
      }}
      className="inline-grid gap-1"
    >
      <input type="hidden" name="patientId" value={patientId} />
      <input type="hidden" name="consentType" value={consentType} />
      <Button type="submit" variant="ghost" size="sm" className="text-destructive h-7 px-2" disabled={pending}>
        Withdraw
      </Button>
      <Feedback state={state} />
    </form>
  );
}
