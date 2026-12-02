import type { PageResult } from "./check-page.ts";
import { NEEDS_PUBLISHING, summarize } from "./summary.ts";

/** Where a page stands, in one label for the page tree. Derived from the same check as the results. */
export type PageStateId =
  | "page-live"
  | "published"
  | "partly"
  | "changes"
  | "new-draft"
  | "draft"
  | "not-published"
  | "held"
  | "should-not-be-live"
  | "no-version"
  | "unknown";
export interface PageState {
  id: PageStateId;
  label: string;
  /** Short addition after the label, e.g. "5 to publish". */
  detail: string;
  /** Full sentence, for the tooltip. */
  hint: string;
}

const TEXT: Record<PageStateId, [label: string, hint: string]> = {
  "page-live": ["Live, not checked", "The page is on the live site. Select it to check its content too."],
  published: ["Published", "The page and all its content are live."],
  partly: ["Partly published", "The page is live, but some of its content or components are not."],
  changes: ["Unpublished changes", "The page is live, but visitors still see older content."],
  "new-draft": ["Published, newer draft", "The page is live. Newer work on it is still in workflow."],
  draft: ["Draft", "Not live. The page is still in workflow."],
  "not-published": ["Not published", "The page is ready, but visitors can't see it yet."],
  held: ["Held back", "Publishing settings or a schedule stop the latest content from going live."],
  "should-not-be-live": ["Should not be live", "Publishing is off or over, but the page is still live."],
  "no-version": ["Not in this language", "The page has no version in this language."],
  unknown: ["Couldn't check", "Not everything could be read, so the status isn't certain."],
};

export function stateOf(id: PageStateId, detail = "", hint?: string): PageState {
  return { id, label: TEXT[id][0], detail, hint: hint ?? TEXT[id][1] };
}

function idOf(r: PageResult): PageStateId {
  const page = r.items.find((i) => i.isPage);
  if (r.status === "no-version") return "no-version";
  if (!page || page.status === "unknown" || page.onLive === undefined) return "unknown";
  if (page.status === "should-not-be-live") return "should-not-be-live";
  if (!page.onLive) {
    if (page.status === "not-published") return "not-published";
    return page.draftState ? "draft" : "held";
  }
  const open = r.items.filter((i) => i.status !== "live" && i.status !== "no-version");
  const missing = open.some((i) => !i.isPage && i.onLive === false && i.status !== "unknown");
  if (missing || r.components.added.length > 0) return "partly";
  if (open.some((i) => NEEDS_PUBLISHING.includes(i.status))) return "changes";
  const waiting = open.filter((i) => i.status === "waiting");
  if (waiting.length > 0) return waiting.some((i) => i.draftState) ? "new-draft" : "held";
  // Anything left unread is never shown as published.
  return r.status === "live" ? "published" : "unknown";
}

export function pageState(r: PageResult): PageState {
  const id = idOf(r);
  const publish = r.items.filter((i) => NEEDS_PUBLISHING.includes(i.status)).length;
  const detail = (id === "partly" || id === "changes") && publish > 0 ? `${publish} to publish` : "";
  const headline = summarize(r).headline;
  return stateOf(id, detail, detail ? `${TEXT[id][1]} ${headline}.` : undefined);
}

/** Where an item is, starting at the site: "Data › Product Highlights › Universal life". */
export function locationText(path: string, sitePath: string | undefined): string {
  const inSite = sitePath !== undefined && path.toLowerCase().startsWith(`${sitePath.toLowerCase()}/`);
  return inSite ? path.slice(sitePath.length + 1).split("/").join(" › ") : path;
}
