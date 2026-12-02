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
  /** The content item that the component shows, when it has one. */
  content?: string;
  status: Status;
  bunches: Bunch[];
}

/** Where an item comes from, in author words. */
export function sourceLabel(use: Use | undefined): string {
  if (!use) return "Linked content";
  const field = use.field.split("/").map(readableName).join(" › ");
  const label = use.isDatasource ? "Main content" : field ? `${field} field` : "Linked content";
  return use.liveOnly ? `${label} (live version only)` : label;
}

/** "Product Highlight › Category field", for the text and CSV reports. */
export function sourceText(item: ItemResult): string {
  return item.uses.map((u) => `${readableName(u.component)} › ${sourceLabel(u)}`).join("; ");
}

export const groupKey = (use: Use) => `${use.component}|${use.dataSource}`;

const combine = (text: string, count: number) =>
  count === 1 ? text : text.replace(/\b([Tt])his item\b/g, (_, t: string) => `${t}hese ${plural(count, "item")}`);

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
        const id = item.differences.length > 0 ? item.id : `${item.status}|${item.reason}|${item.next}`;
        bunches.set(id, [...(bunches.get(id) ?? []), item]);
      }
      const main = r.items.find((i) => i.uses.some((u) => u.isDatasource && groupKey(u) === key));
      return {
        key,
        title: !use ? "Other content" : use.component === "Page" ? "Linked from page fields" : readableName(use.component),
        content: main?.name,
        status: worst(items.map((i) => i.status)),
        bunches: [...bunches.values()].map(toBunch).sort(byStatus),
      };
    })
    .sort(byStatus);
}

function toBunch(items: ItemResult[]): Bunch {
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
    reason: combine(first.reason, items.length),
    next: combine(first.next, items.length),
    rows: [...rows].map(([source, list]) => ({ source, items: list })),
    items,
  };
}
