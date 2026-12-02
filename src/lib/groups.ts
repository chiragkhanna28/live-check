import type { ItemResult, PageResult } from "./check-page.ts";
import type { Use } from "./layout.ts";
import { plural, readableName } from "./summary.ts";
import { STATUS_ORDER, type Status, worst } from "./verdict.ts";

/** Content that needs attention, arranged the way an author sees the page: by component, then by field. */
export interface Row {
  /** Where the items are picked: "Main content", "Category field" and so on. */
  source: string;
  items: ItemResult[];
}
/** Items with the same problem and the same fix. */
export interface Bunch {
  status: Status;
  reason: string;
  next: string;
  rows: Row[];
  items: ItemResult[];
}
export interface ContentGroup {
  key: string;
  title: string;
  /** The component's datasource item, when it has one. */
  datasource?: ItemResult;
  /** The datasource is live; only items it links to need attention. */
  datasourceLive: boolean;
  status: Status;
  bunches: Bunch[];
}

/** Where an item comes from, in author words. */
export function sourceLabel(use: Use | undefined): string {
  if (!use) return "Linked content";
  // Queries often name fields in lower case ("features").
  const field = use.field
    .split("/")
    .map((name) => readableName(name).replace(/^[a-z]/, (c) => c.toUpperCase()))
    .join(" › ");
  const label = use.isDatasource ? "Main content" : field ? `${field} field` : "Linked content";
  return use.liveOnly ? `${label} (live version only)` : label;
}

/** "Product Highlight › Category field", for the text and CSV reports. */
export function sourceText(item: ItemResult): string {
  return item.uses.map((u) => `${readableName(u.component)} › ${sourceLabel(u)}`).join("; ");
}

export const groupKey = (use: Use) => `${use.component}|${use.dataSource}`;

/** "Publish this item" → "Publish “Lifetime Income”", or "Publish these 3 items". */
const combine = (text: string, items: ItemResult[]) =>
  items.length === 1
    ? text.replace(/^Publish this item\b/, `Publish "${items[0]?.name}"`)
    : text.replace(/\b([Tt])his item\b/g, (_, t: string) => `${t}hese ${plural(items.length, "item")}`);

/** The datasource is live, so say exactly what isn't and where it is picked. */
function linkedReason(items: ItemResult[]): string {
  const fields = [...new Set(items.map((i) => sourceLabel(i.uses[0])))];
  const known = fields.every((f) => f.endsWith(" field"));
  const where = known ? ` picked in the ${fields.join(" and ")}` : " linked from it";
  return `${plural(items.length, "item")}${where} ${items.length === 1 ? "is" : "are"} not on the live site yet.`;
}

const byStatus = (a: { status: Status }, b: { status: Status }) =>
  STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status);

/** An item used in several places is listed once, in the first of them. */
export function contentGroups(r: PageResult): ContentGroup[] {
  const groups = new Map<string, ItemResult[]>();
  for (const item of r.items) {
    if (item.isPage || item.status === "live") continue;
    const key = item.uses[0] ? groupKey(item.uses[0]) : "";
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }

  return [...groups]
    .map(([key, items]): ContentGroup => {
      const use = items[0]?.uses[0];
      const bunches = new Map<string, ItemResult[]>();
      for (const item of items) {
        // Changed fields need their own comparison, so those items stay separate.
        // Content and its image are both published, so they are one step.
        const why = item.status === "not-published" ? "" : item.reason;
        const id = item.differences.length > 0 ? item.id : `${item.status}|${why}|${item.next}`;
        bunches.set(id, [...(bunches.get(id) ?? []), item]);
      }
      const datasource = r.items.find((i) => i.uses.some((u) => u.isDatasource && groupKey(u) === key));
      const datasourceLive = datasource?.status === "live";
      return {
        key,
        title: !use ? "Other content" : use.component === "Page" ? "Linked from page fields" : readableName(use.component),
        datasource,
        datasourceLive,
        status: worst(items.map((i) => i.status)),
        bunches: [...bunches.values()].map((list) => toBunch(list, datasourceLive)).sort(byStatus),
      };
    })
    .sort(byStatus);
}

function toBunch(items: ItemResult[], datasourceLive: boolean): Bunch {
  const first = items[0] as ItemResult;
  const rows = new Map<string, ItemResult[]>();
  // A datasource given as a path is found last, but authors look for the main content first.
  const isMain = (item: ItemResult) => Number(item.uses[0]?.isDatasource ?? false);
  for (const item of [...items].sort((a, b) => isMain(b) - isMain(a))) {
    const source = sourceLabel(item.uses[0]);
    rows.set(source, [...(rows.get(source) ?? []), item]);
  }
  return {
    status: first.status,
    reason:
      datasourceLive && first.status === "not-published"
        ? linkedReason(items)
        : items.some((i) => i.reason !== first.reason)
          ? `Visitors can't see these ${plural(items.length, "item")} yet: they were not found on the live site.`
          : combine(first.reason, items),
    next: combine(first.next, items),
    rows: [...rows].map(([source, list]) => ({ source, items: list })),
    items,
  };
}
