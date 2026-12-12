import { cn } from "@/lib/utils";
import { label, PRIORITY_LABEL } from "@/lib/labels";

const STYLES: Record<string, string> = {
  emergency: "bg-[var(--chip-emergency-bg)] text-[var(--chip-emergency-fg)]",
  urgent: "bg-[var(--chip-urgent-bg)] text-[var(--chip-urgent-fg)]",
  follow_up: "bg-[var(--chip-follow-bg)] text-[var(--chip-follow-fg)]",
  routine: "bg-[var(--chip-routine-bg)] text-[var(--chip-routine-fg)]",
};

export function PriorityBadge({ priority, className }: { priority: string; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex h-6 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium",
        STYLES[priority] ?? "bg-muted text-ink-2",
        className,
      )}
    >
      <span aria-hidden className="size-1.5 rounded-full bg-current" />
      {label(PRIORITY_LABEL, priority)}
    </span>
  );
}
