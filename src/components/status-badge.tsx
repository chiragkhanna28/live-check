import {
  mdiAlert,
  mdiCheckCircle,
  mdiClockOutline,
  mdiCloseCircle,
  mdiHelpCircleOutline,
  mdiTranslate,
} from "@mdi/js";
import { Badge } from "@/components/ui/badge";
import { Icon } from "@/lib/icon";
import { STATUS_LABEL } from "@/lib/report";
import type { Status } from "@/lib/verdict";

/** One look per status, shared by badges, tiles, banners and card edges. */
export const STATUS_STYLE: Record<
  Status,
  {
    icon: string;
    scheme: "success" | "warning" | "primary" | "danger" | "neutral";
    /** Text color, tinted background and card edge. */
    text: string;
    tint: string;
    edge: string;
  }
> = {
  live: { icon: mdiCheckCircle, scheme: "success", text: "text-success-fg", tint: "bg-success-bg", edge: "border-l-success-500" },
  changed: { icon: mdiAlert, scheme: "warning", text: "text-warning-fg", tint: "bg-warning-bg", edge: "border-l-warning-500" },
  waiting: { icon: mdiClockOutline, scheme: "primary", text: "text-primary-fg", tint: "bg-primary-bg", edge: "border-l-primary-500" },
  "not-published": { icon: mdiCloseCircle, scheme: "danger", text: "text-danger-fg", tint: "bg-danger-bg", edge: "border-l-danger-500" },
  "should-not-be-live": { icon: mdiCloseCircle, scheme: "danger", text: "text-danger-fg", tint: "bg-danger-bg", edge: "border-l-danger-500" },
  "no-version": { icon: mdiTranslate, scheme: "neutral", text: "text-neutral-fg", tint: "bg-neutral-bg", edge: "border-l-border-color" },
  unknown: { icon: mdiHelpCircleOutline, scheme: "neutral", text: "text-neutral-fg", tint: "bg-neutral-bg", edge: "border-l-border-color" },
};

/** Icon and words, so the status never depends on color alone. */
export function StatusBadge({ status, label = STATUS_LABEL[status] }: { status: Status; label?: string }) {
  const { icon, scheme } = STATUS_STYLE[status];
  return (
    <Badge colorScheme={scheme} className="h-6 shrink-0 gap-1 rounded-full px-2.5 text-xs font-semibold">
      <Icon path={icon} className="size-3.5" aria-hidden />
      {label}
    </Badge>
  );
}
