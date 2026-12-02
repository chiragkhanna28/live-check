import {
  mdiCheckCircle,
  mdiCheckCircleOutline,
  mdiCircleEditOutline,
  mdiCircleHalfFull,
  mdiCircleOffOutline,
  mdiCircleOutline,
  mdiClockOutline,
  mdiCloseCircle,
  mdiHelpCircleOutline,
  mdiPencilCircle,
  mdiTranslate,
} from "@mdi/js";
import { Spinner } from "@/components/ui/spinner";
import { Icon } from "@/lib/icon";
import type { PageState, PageStateId } from "@/lib/page-state";
import { cn } from "@/lib/utils";

/** Each state has its own icon shape, so it never depends on color alone. */
const LOOK: Record<PageStateId, { icon: string; text: string; tint: string }> = {
  "page-live": { icon: mdiCheckCircleOutline, text: "text-neutral-fg", tint: "bg-neutral-bg" },
  published: { icon: mdiCheckCircle, text: "text-success-fg", tint: "bg-success-bg" },
  partly: { icon: mdiCircleHalfFull, text: "text-warning-fg", tint: "bg-warning-bg" },
  changes: { icon: mdiCircleEditOutline, text: "text-warning-fg", tint: "bg-warning-bg" },
  "new-draft": { icon: mdiPencilCircle, text: "text-primary-fg", tint: "bg-primary-bg" },
  draft: { icon: mdiPencilCircle, text: "text-neutral-fg", tint: "bg-neutral-bg" },
  "not-published": { icon: mdiCircleOffOutline, text: "text-danger-fg", tint: "bg-danger-bg" },
  held: { icon: mdiClockOutline, text: "text-primary-fg", tint: "bg-primary-bg" },
  "should-not-be-live": { icon: mdiCloseCircle, text: "text-danger-fg", tint: "bg-danger-bg" },
  "no-version": { icon: mdiTranslate, text: "text-neutral-fg", tint: "bg-neutral-bg" },
  unknown: { icon: mdiHelpCircleOutline, text: "text-neutral-fg", tint: "bg-neutral-bg" },
};

type State = PageState | "checking" | undefined;

/** Status as a round icon, at the start of a page row. */
export function PageStateIcon({ state }: { state: State }) {
  const look = state && state !== "checking" ? LOOK[state.id] : undefined;
  return (
    <span
      className={cn("flex size-7 shrink-0 items-center justify-center rounded-full", look ? look.tint : "bg-neutral-bg")}
      aria-hidden
    >
      {state === "checking" ? (
        <Spinner className="size-4" />
      ) : (
        <Icon path={look?.icon ?? mdiCircleOutline} className={cn("size-4", look ? look.text : "text-subtle-text")} />
      )}
    </span>
  );
}

/** Status in words, under the page name. */
export function PageStateText({ state }: { state: State }) {
  if (!state || state === "checking") {
    return <span className="block text-xs font-normal text-subtle-text">{state ? "Checking…" : "Not checked yet"}</span>;
  }
  return <span className={cn("block truncate text-xs font-normal", LOOK[state.id].text)}>{state.label}</span>;
}
