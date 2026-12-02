import type { FieldDifference } from "./compare.ts";

/** What the Authoring API says about one item in one language. */
export interface AuthoringFacts {
  name: string;
  path: string;
  /** Whether a version exists in the checked language. */
  hasVersion: boolean;
  updated?: string;
  neverPublish?: boolean;
  hideVersion?: boolean;
  publishFrom?: Date;
  publishTo?: Date;
  validFrom?: Date;
  validTo?: Date;
  /** Null: not in a workflow, or the state could not be read. */
  workflow: { state: string; final: boolean } | null;
  /** Nearest parent that can't be published now. */
  blockedBy?: { path: string; reason: string };
}

/** Item on Experience Edge live. `undefined`: could not be read, which is never reported as "not published". */
export type EdgeState = { exists: boolean; updated?: string } | undefined;

export type Status =
  | "live"
  | "changed"
  | "waiting"
  | "not-published"
  | "should-not-be-live"
  | "no-version"
  | "unknown";

export interface Verdict {
  status: Status;
  /** Why, in one plain sentence. */
  reason: string;
  /** What to do. Empty when nothing is needed. */
  next: string;
}

/** Sitecore date fields: "20260115T093000Z". Empty and minimum dates mean "not set". */
export function parseSitecoreDate(value: string | null | undefined): Date | undefined {
  const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})/.exec(value ?? "");
  if (!m || m[1] === "0001" || m[1] === "9999") return undefined;
  const date = new Date(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}Z`);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

const when = (d: Date) => `${d.toISOString().slice(0, 16).replace("T", " ")} UTC`;

/** Why the item can't be published at all right now. */
export function itemRestriction(f: AuthoringFacts, now: Date): string | undefined {
  if (f.neverPublish) return "Publishing is turned off for this item.";
  if (f.publishFrom && f.publishFrom > now) return `The item is scheduled to publish from ${when(f.publishFrom)}.`;
  if (f.publishTo && f.publishTo <= now) return `The item's publishing period ended on ${when(f.publishTo)}.`;
  if (f.blockedBy) return `A parent item (${f.blockedBy.path}) can't be published: ${f.blockedBy.reason}`;
  return undefined;
}

/** Why the latest version can't be published. An older version may still be live. */
export function versionRestriction(f: AuthoringFacts, now: Date): string | undefined {
  if (f.hideVersion) return "The latest version is hidden from publishing.";
  if (f.validFrom && f.validFrom > now) return `The latest version is scheduled from ${when(f.validFrom)}.`;
  if (f.validTo && f.validTo <= now) return `The latest version expired on ${when(f.validTo)}.`;
  if (f.workflow && !f.workflow.final) return `The latest version is in workflow state "${f.workflow.state}".`;
  return undefined;
}

const unknown = (reason: string, next = "Run the check again."): Verdict => ({ status: "unknown", reason, next });

export function decide(input: {
  /** Null: not found in authoring. Undefined: could not be read. */
  facts: AuthoringFacts | null | undefined;
  live: EdgeState;
  /** Undefined: values could not be compared. */
  differences?: FieldDifference[];
  language: string;
  now: Date;
}): Verdict {
  const { facts, live, differences, language, now } = input;
  if (!live) return unknown("Experience Edge could not be read for this item.");
  if (facts === undefined) return unknown("The item could not be read in authoring.");
  if (facts === null) {
    // "Not found" can also mean no read access, so it is never stated as deleted.
    return live.exists
      ? unknown(
          "The item is live but was not found in authoring. It was deleted, or you don't have access to it.",
          "Ask an administrator to check the item.",
        )
      : unknown("The item was not found in authoring or on Experience Edge.", "Check the component's datasource.");
  }

  if (!facts.hasVersion) {
    return live.exists
      ? unknown(
          `Authoring has no ${language} version, but Experience Edge returns the item for ${language}. Language fallback or a deleted version can cause this.`,
          "Check language fallback. If the version was deleted, publish the item.",
        )
      : {
          status: "no-version",
          reason: `There is no ${language} version, so there is nothing to publish.`,
          next: `Add a ${language} version if this language needs the item.`,
        };
  }

  const blocked = itemRestriction(facts, now);
  const pending = versionRestriction(facts, now);
  const nextForPending =
    facts.workflow && !facts.workflow.final
      ? "Complete the workflow, then publish the item."
      : "Check the version's publishing settings.";

  if (!live.exists) {
    if (blocked) return { status: "waiting", reason: blocked, next: "Change the publishing settings if it should be live." };
    if (pending) return { status: "waiting", reason: pending, next: nextForPending };
    return {
      status: "not-published",
      reason: `Visitors can't see this content yet. It is ready, but was not found on the live site.`,
      next: `Publish this item in ${language}.`,
    };
  }

  if (blocked) {
    return {
      status: "should-not-be-live",
      reason: `${blocked} It is still on Experience Edge.`,
      next: "Publish the item again to remove it from live.",
    };
  }

  if (differences === undefined) {
    // No field values: fall back to the update time, which Edge serves by default.
    if (!facts.updated || !live.updated) return unknown("The item is on Experience Edge, but its content could not be compared.");
    if (facts.updated === live.updated) return { status: "live", reason: "Live has the same update time as authoring.", next: "" };
    if (pending) return { status: "waiting", reason: `${pending} An earlier update is live.`, next: nextForPending };
    return { status: "changed", reason: "Live has a different update time from authoring.", next: `Publish this item in ${language}.` };
  }
  if (differences.length === 0) return { status: "live", reason: "Live matches the latest content.", next: "" };
  if (pending) return { status: "waiting", reason: `${pending} Visitors still see the old version.`, next: nextForPending };
  return {
    status: "changed",
    reason: differences.length === 1 ? "Visitors still see the old version of 1 field." : `Visitors still see the old version of ${differences.length} fields.`,
    next: `Publish this item in ${language}. If you just published, wait 90 seconds and check again.`,
  };
}

/** Worst first. */
export const STATUS_ORDER: Status[] = [
  "should-not-be-live",
  "not-published",
  "changed",
  "waiting",
  "unknown",
  "no-version",
  "live",
];
export const worst = (list: Status[]): Status => STATUS_ORDER.find((s) => list.includes(s)) ?? "unknown";
