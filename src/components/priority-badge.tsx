import { cn } from "@/lib/utils";
import { label, PRIORITY_LABEL } from "@/lib/labels";

const STYLES: Record<string, string> = {
  emergency: "bg-red-600 text-white",
  urgent: "bg-orange-100 text-orange-800 ring-1 ring-orange-300",
  follow_up: "bg-amber-50 text-amber-800 ring-1 ring-amber-200",
  routine: "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200",
};

export function PriorityBadge({ priority }: { priority: string }) {
  return (
    <span className={cn("inline-flex rounded-full px-2 py-0.5 text-xs font-medium", STYLES[priority] ?? "bg-muted")}>
      {label(PRIORITY_LABEL, priority)}
    </span>
  );
}
