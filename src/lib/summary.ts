import type { ItemResult, PageResult } from "./check-page.ts";
import { STATUS_ORDER, type Status } from "./verdict.ts";

/** The plain-language answer for one page: what to publish, split into the page and its content. */
export interface Line {
  label: string;
  text: string;
  status: Status;
}
export interface Summary {
  headline: string;
  status: Status;
  lines: Line[];
}

export const NEEDS_PUBLISHING: Status[] = ["should-not-be-live", "not-published", "changed"];
export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

const PAGE_TEXT: Record<Status, string> = {
  live: "up to date",
  changed: "needs publishing",
  waiting: "waiting, can't be published yet",
  "not-published": "not live yet, needs publishing",
  "should-not-be-live": "still live, but shouldn't be",
  "no-version": "doesn't exist in this language",
  unknown: "couldn't be checked",
};

const worstOf = (items: ItemResult[]): Status =>
  STATUS_ORDER.find((s) => items.some((i) => i.status === s)) ?? "live";

function contentText(items: ItemResult[]): string {
  if (items.length === 0) return "none on this page";
  const count = (statuses: Status[]) => items.filter((i) => statuses.includes(i.status)).length;
  const publish = count(NEEDS_PUBLISHING);
  const waiting = count(["waiting"]);
  const missing = count(["no-version"]);
  const unknown = count(["unknown"]);
  const parts = [
    publish > 0 && (publish === 1 ? "1 item needs publishing" : `${publish} items need publishing`),
    waiting > 0 && `${waiting} waiting`,
    missing > 0 && `${missing} not in this language`,
    unknown > 0 && `${unknown} couldn't be checked`,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(", ") : items.length === 1 ? "up to date" : `all ${items.length} items up to date`;
}

/** Status to show for a whole page. "Not live yet" is kept for a page that itself isn't live. */
export function pageStatus(r: PageResult): Status {
  const page = r.items.find((i) => i.isPage);
  return NEEDS_PUBLISHING.includes(r.status) && r.status !== page?.status ? "changed" : r.status;
}

export function summarize(r: PageResult): Summary {
  const page = r.items.find((i) => i.isPage);
  const content = r.items.filter((i) => !i.isPage);
  if (r.status === "no-version") {
    return { headline: `This page doesn't exist in ${r.language}`, status: r.status, lines: [] };
  }
  const publish = r.items.filter((i) => NEEDS_PUBLISHING.includes(i.status)).length;
  const waiting = r.items.filter((i) => i.status === "waiting").length;
  const headline =
    publish > 0
      ? `${plural(publish, "thing")} to publish`
      : waiting > 0
        ? `${plural(waiting, "thing")} waiting, nothing to publish yet`
        : r.status === "live"
          ? "Everything is live"
          : "This page couldn't be fully checked";
  const lines: Line[] = [{ label: "Page", text: PAGE_TEXT[page?.status ?? "unknown"], status: page?.status ?? "unknown" }];
  if (content.length > 0) lines.push({ label: "Content on the page", text: contentText(content), status: worstOf(content) });
  return { headline, status: pageStatus(r), lines };
}

/** "ContentBlock" → "Content Block". */
export function readableName(name: string): string {
  return name.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/[-_]+/g, " ");
}
