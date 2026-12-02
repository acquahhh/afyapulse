"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { removeRecording, saveQuestion, uploadRecording, type RecState } from "@/lib/recordings/actions";

const initial: RecState = { error: null, done: null };

function Note({ state }: { state: RecState }) {
  if (state.error) return <p className="text-destructive text-xs">{state.error}</p>;
  if (state.done) return <p className="text-xs text-emerald-700">{state.done}</p>;
  return null;
}

export function QuestionTextForm({ id, text, checked, label }: { id: string; text: string; checked: boolean; label: string }) {
  const [state, action, pending] = useActionState(saveQuestion, initial);
  return (
    <form action={action} className="grid gap-2">
      <input type="hidden" name="id" value={id} />
      <textarea
        name="prompt_text"
        defaultValue={text}
        rows={3}
        aria-label={`Wording: ${label}`}
        className="border-input focus-visible:ring-ring/50 rounded-md border bg-transparent px-3 py-2 text-sm outline-none focus-visible:ring-[3px]"
      />
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-xs">
          <input type="checkbox" name="checked" defaultChecked={checked} aria-label={`Wording checked: ${label}`} />
          Wording checked by a native speaker
        </label>
        <Button type="submit" size="sm" variant="outline" disabled={pending}>Save wording</Button>
        <Note state={state} />
      </div>
    </form>
  );
}

export function RecordingUploadForm({ id, label, hasRecording }: { id: string; label: string; hasRecording: boolean }) {
  const [state, action, pending] = useActionState(uploadRecording, initial);
  const [rmState, rmAction, rmPending] = useActionState(removeRecording, initial);
  return (
    <div className="grid gap-2">
      <form action={action} className="flex flex-wrap items-center gap-2">
        <input type="hidden" name="id" value={id} />
        <input type="file" name="file" accept=".mp3,.wav,audio/mpeg,audio/wav" aria-label={`Recording file: ${label}`} className="max-w-56 text-xs" />
        <Button type="submit" size="sm" disabled={pending}>{pending ? "Uploading…" : hasRecording ? "Replace" : "Upload"}</Button>
      </form>
      <Note state={state} />
      {hasRecording ? (
        <form action={rmAction}>
          <input type="hidden" name="id" value={id} />
          <Button type="submit" size="sm" variant="ghost" className="text-destructive h-7 px-2" disabled={rmPending}>Remove recording</Button>
          <Note state={rmState} />
        </form>
      ) : null}
    </div>
  );
}
