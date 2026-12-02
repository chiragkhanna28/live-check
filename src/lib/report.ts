import type { ItemResult, PageResult } from "./check-page.ts";
import { toCsv } from "./csv.ts";
import { sourceText } from "./groups.ts";
import { STATUS_ORDER, type Status } from "./verdict.ts";

export const STATUS_LABEL: Record<Status, string> = {
  live: "Up to date",
  changed: "Needs publishing",
  waiting: "Waiting",
  "not-published": "Not live yet",
  "should-not-be-live": "Should not be live",
  "no-version": "Not in this language",
  unknown: "Couldn't check",
};

const rank = (s: Status) => STATUS_ORDER.indexOf(s);

/** Items that need attention, worst first. */
export const findings = (r: PageResult): ItemResult[] =>
  r.items.filter((i) => i.status !== "live").sort((a, b) => rank(a.status) - rank(b.status));

/** Component changes as one list, for the text and CSV reports. */
function componentLines(r: PageResult) {
  const { added, removed, changed, reordered } = r.components;
  return [
    ...added.map((c) => ({ what: "Component not live yet", name: c.name, uid: c.uid, detail: c.placeholder, fields: "" })),
    ...removed.map((c) => ({ what: "Component still live", name: c.name, uid: c.uid, detail: c.placeholder, fields: "" })),
    ...changed.map(({ component: c, differences }) => ({
      what: "Component changed",
      name: c.name,
      uid: c.uid,
      detail: differences.map((d) => `${d.field}: live "${d.live ?? ""}", latest "${d.latest ?? ""}"`).join("; "),
      fields: differences.map((d) => d.field).join("; "),
    })),
    ...reordered.map((name) => ({ what: "Component order changed", name, uid: "", detail: "", fields: "" })),
  ];
}

export function textReport(r: PageResult): string {
  const lines = [
    `LiveCheck: ${r.page.name} (${r.language})`,
    `Status: ${STATUS_LABEL[r.status]}`,
    `Path: ${r.page.path}`,
    `Checked: ${r.checkedAt}`,
    "",
  ];
  for (const i of findings(r)) {
    lines.push(`- ${i.name}: ${STATUS_LABEL[i.status]}`, `  Item: ${`${i.id} ${i.path}`.trim()}`, `  Why: ${i.reason}`);
    if (!i.isPage && i.uses.length) lines.push(`  Used in: ${sourceText(i)}`);
    if (i.differences.length) lines.push(`  Fields: ${i.differences.map((d) => d.field).join(", ")}`);
    if (i.next) lines.push(`  Next: ${i.next}`);
  }
  for (const c of componentLines(r)) lines.push(`- ${c.what}: ${c.name}${c.detail ? ` (${c.detail})` : ""}`);
  if (r.componentsHeldBy) lines.push(`  Why: ${r.componentsHeldBy}`);
  for (const n of r.notes) lines.push(`- Note: ${n}`);
  return lines.join("\n");
}

const HEADERS = [
  "Site",
  "Page",
  "Language",
  "Page status",
  "Item",
  "Item path",
  "ID",
  "Used in",
  "Item status",
  "Reason",
  "Fields",
  "Next step",
  "Checked (UTC)",
];

export interface CheckFailure {
  page: string;
  language: string;
  error: string;
}

export function csvReport(results: PageResult[], failures: CheckFailure[]): string {
  const rows: unknown[][] = [];
  for (const r of results) {
    const start = rows.length;
    const row = (...cells: unknown[]) =>
      rows.push([r.page.siteName, r.page.path, r.language, STATUS_LABEL[r.status], ...cells, r.checkedAt]);
    for (const i of findings(r)) {
      row(i.name, i.path, i.id, i.isPage ? "" : sourceText(i), STATUS_LABEL[i.status], i.reason, i.differences.map((d) => d.field).join("; "), i.next);
    }
    for (const c of componentLines(r)) {
      row(c.name, "", c.uid, "", c.what, r.componentsHeldBy ?? c.detail, c.fields, r.items.find((i) => i.isPage)?.next ?? "");
    }
    for (const n of r.notes) row("", "", "", "", "Note", n, "", "");
    if (rows.length === start) row("", "", "", "", "", "", "", "");
  }
  for (const f of failures) rows.push(["", f.page, f.language, "Check failed", "", "", "", "", "", f.error, "", "", ""]);
  return toCsv(HEADERS, rows);
}

export interface RootCause {
  item: ItemResult;
  language: string;
  pages: string[];
}

/** One entry per item and language, with every page it affects: one shared item is one problem, not forty. */
export function rootCauses(results: PageResult[]): RootCause[] {
  const map = new Map<string, RootCause>();
  for (const r of results) {
    for (const item of findings(r)) {
      // The page isn't in this language at all: its missing datasource versions add nothing.
      if (r.status === "no-version" && !item.isPage) continue;
      const key = `${item.id}|${r.language}`;
      const entry = map.get(key) ?? { item, language: r.language, pages: [] };
      entry.pages.push(r.page.path);
      map.set(key, entry);
    }
  }
  return [...map.values()].sort((a, b) => rank(a.item.status) - rank(b.item.status) || b.pages.length - a.pages.length);
}
