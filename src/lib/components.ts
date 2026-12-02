import { type FieldDifference, normalizeValue } from "./compare.ts";
import type { LayoutComponent, LayoutModel } from "./layout.ts";

/**
 * Compares the components on the latest and live page: added, removed, moved,
 * and changed settings (variant, styles, datasource and other parameters).
 * These are stored on the page or its designs, not on the datasource items.
 */
export interface ComponentChange {
  component: LayoutComponent;
  differences: FieldDifference[];
}
export interface ComponentChanges {
  added: LayoutComponent[];
  removed: LayoutComponent[];
  changed: ComponentChange[];
  /** Placeholders whose components are in a different order. */
  reordered: string[];
}

export const NO_CHANGES: ComponentChanges = { added: [], removed: [], changed: [], reordered: [] };
export const countChanges = (c: ComponentChanges) =>
  c.added.length + c.removed.length + c.changed.length + c.reordered.length;

/** Where the changed components are stored, which decides what has to be published. */
export type Origin = "page" | "design" | "unsure";

/**
 * `pageLayout`: the page's own presentation fields in authoring (undefined: not
 * read). A component whose ID is in them belongs to the page; otherwise it comes
 * from a partial or page design. Removed components and order can't be traced.
 */
export function originOf(c: ComponentChanges, pageLayout: string | undefined): Origin {
  if (pageLayout === undefined || c.removed.length + c.reordered.length > 0) return "unsure";
  const text = pageLayout.replace(/[{}-]/g, "").toLowerCase();
  const own = [...c.added, ...c.changed.map((x) => x.component)].map((x) => text.includes(x.uid));
  return own.every(Boolean) ? "page" : own.some(Boolean) ? "unsure" : "design";
}

export function publishStep(origin: Origin, language: string): string {
  if (origin === "page") return `Publish this page in ${language}.`;
  if (origin === "design") return `Publish the partial or page design that holds the component, in ${language}.`;
  return `Publish this page in ${language}. If the component comes from a partial or page design, publish that design too.`;
}

/** Parameter names as authors know them. */
const LABEL: Record<string, string> = { FieldNames: "Variant", GridParameters: "Grid size", CSSStyles: "CSS styles" };

function settings(c: LayoutComponent): Map<string, string> {
  const map = new Map<string, string>([["Component", c.name]]);
  for (const [name, value] of Object.entries(c.params)) map.set(LABEL[name] ?? name, value);
  // A datasource path can't be compared with an ID, so only like with like (see compareComponents).
  map.set("Datasource", c.dataSource);
  map.set("Placeholder", c.placeholderKey);
  return map;
}

const isPath = (v: string) => v.startsWith("local:") || v.startsWith("/");

export function compareComponents(latest: LayoutModel, live: LayoutModel): ComponentChanges {
  const only = (a: LayoutModel, b: LayoutModel) => [...a.components.values()].filter((c) => !b.components.has(c.uid));
  const changed: ComponentChange[] = [];
  const inLatest = new Map<string, string[]>();
  const inLive = new Map<string, string[]>();
  const place = (map: Map<string, string[]>, c: LayoutComponent) =>
    map.set(c.placeholderKey, [...(map.get(c.placeholderKey) ?? []), c.uid]);

  for (const component of latest.components.values()) {
    const other = live.components.get(component.uid);
    if (!other) continue;
    const a = settings(component);
    const b = settings(other);
    const differences = [...new Set([...a.keys(), ...b.keys()])]
      .filter((field) => {
        const x = a.get(field) ?? "";
        const y = b.get(field) ?? "";
        if (field === "Datasource" && isPath(x) !== isPath(y)) return false;
        return normalizeValue(x) !== normalizeValue(y);
      })
      .map((field) => ({ field, latest: a.get(field) ?? null, live: b.get(field) ?? null }));
    if (differences.length > 0) changed.push({ component, differences });
    if (component.placeholderKey === other.placeholderKey) place(inLatest, component);
  }
  for (const c of live.components.values()) {
    if (latest.components.get(c.uid)?.placeholderKey === c.placeholderKey) place(inLive, c);
  }
  const reordered = [...inLatest]
    .filter(([key, uids]) => uids.join() !== (inLive.get(key) ?? []).join())
    .map(([key]) => key.split("/").pop() || key);

  return { added: only(latest, live), removed: only(live, latest), changed, reordered };
}
