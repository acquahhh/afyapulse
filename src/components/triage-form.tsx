"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { triageCall, type TriageState } from "@/lib/alerts/actions";

export function TriageForm({ callId, canAcknowledge }: { callId: string; canAcknowledge: boolean }) {
  const [state, action, pending] = useActionState<TriageState, FormData>(triageCall, { error: null, done: null });

  return (
    <form action={action} className="grid gap-2" data-testid="triage-form">
      <input type="hidden" name="callId" value={callId} />
      <Label htmlFor={`note-${callId}`}>What did you do?</Label>
      <textarea
        id={`note-${callId}`}
        name="note"
        rows={2}
        maxLength={2000}
        placeholder="e.g. Called the patient, referred to the health centre pharmacy"
        className="border-input focus-visible:ring-ring/50 rounded-md border bg-transparent px-3 py-2 text-sm outline-none focus-visible:ring-[3px]"
      />
      <div className="flex flex-wrap gap-2">
        {canAcknowledge ? (
          <Button type="submit" name="action" value="acknowledge" variant="outline" size="sm" disabled={pending}>
            Mark as being handled
          </Button>
        ) : null}
        <Button type="submit" name="action" value="resolve" size="sm" disabled={pending}>
          Resolve
        </Button>
        <Button type="submit" name="action" value="dismiss" variant="ghost" size="sm" disabled={pending}>
          Not needed
        </Button>
      </div>
      {state.error ? <p className="text-destructive text-sm">{state.error}</p> : null}
      {state.done ? <p className="text-sm text-emerald-700">{state.done}</p> : null}
    </form>
  );
}
