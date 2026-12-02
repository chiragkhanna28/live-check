/**
 * Reads the items and components a page uses from its rendered layout JSON
 * (`layout(...) { item { rendered } }`). The layout only tells which items
 * matter; whether each one is published is checked item by item.
 */
import { normalizeValue } from "./compare.ts";

export interface LayoutComponent {
  uid: string;
  name: string;
  placeholder: string;
  /** Full placeholder key, to notice a move. */
  placeholderKey: string;
  /** Normalized ID, or a path. Empty: none. */
  dataSource: string;
  /** Rendering parameters: variant (FieldNames), styles and so on. */
  params: Record<string, string>;
  /** Everything the component gets, without the differences between the endpoints. */
  content?: string;
}
/** One place where an item is used. */
export interface Use {
  component: string;
  /** Datasource of that component: normalized ID, or a path. Empty: none. */
  dataSource: string;
  /** The item is the component's own datasource. */
  isDatasource: boolean;
  /** Field the item is picked in ("Features", or "Features/Icon" inside another item). Empty: not known. */
  field: string;
  /** Only the live page uses the item here. */
  liveOnly?: boolean;
}
export interface LayoutModel {
  routeId?: string;
  /** Item ID → names of the components that use it. */
  items: Map<string, Set<string>>;
  components: Map<string, LayoutComponent>;
  /** Datasources given as a path ("local:/Data/x", "/sitecore/…") → component names. */
  paths: Map<string, Set<string>>;
  /** Item ID or datasource path, as in `items` and `paths` → where it is used, in page order. */
  uses: Map<string, Use[]>;
  /** Item ID → the copies of its fields inside the layout. This is what the website gets. */
  copies: Map<string, Set<string>>;
  /** Items that a component's GraphQL query reads. Edge reads them when the page is requested. */
  queried: Set<string>;
  /** "Component › field" of queried items whose ID the query doesn't return, so they can't be checked. */
  unidentified: Set<string>;
}

const GUID = /^\{?[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}\}?$/i;

export function isGuid(value: unknown): value is string {
  return typeof value === "string" && GUID.test(value);
}

/** Lower-case GUID without braces or dashes: the form the Authoring API returns. */
export function normalizeId(value: string): string {
  return value.replace(/[{}-]/g, "").toLowerCase();
}

/** Route for the layout query: the page path below the site's home item. */
export function routePathFor(pagePath: string, homePath: string): string | undefined {
  const page = pagePath.replace(/\/+$/, "");
  const home = homePath.replace(/\/+$/, "");
  if (page.toLowerCase() === home.toLowerCase()) return "/";
  return page.toLowerCase().startsWith(`${home.toLowerCase()}/`) ? page.slice(home.length) : undefined;
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
/** Parts of a query result that are not content items. */
const NOT_CONTENT = new Set(["template", "language", "pageInfo"]);
/** What a query calls the component's own datasource and the page. */
const OWN = new Set(["datasource", "contextItem"]);
const MAX_DEPTH = 40;
/** Keys the layout adds around a field's value (default and GraphQL contents); not author fields. */
const WRAPPERS = new Set(
  "fields value jsonValue targetItem targetItems data datasource contextItem item items results children".split(" "),
);

/** A value as text to compare: same keys order, no empty parts, and without what only the endpoint adds. */
export function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (isObj(value)) {
    const parts = Object.entries(value)
      .filter(([, v]) => v !== null && v !== undefined && v !== "")
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([k, v]) => `${k}:${canonical(v)}`);
    return `{${parts.join(",")}}`;
  }
  return JSON.stringify(typeof value === "string" ? normalizeValue(value) : value);
}

export function readLayout(rendered: unknown): LayoutModel {
  const root = isObj(rendered) && isObj(rendered.sitecore) ? rendered.sitecore : rendered;
  const route = isObj(root) && isObj(root.route) ? root.route : undefined;
  const model: LayoutModel = { items: new Map(), components: new Map(), paths: new Map(), uses: new Map(), copies: new Map(), queried: new Set(), unidentified: new Set() };

  const track = (map: Map<string, Set<string>>, key: string, component: string) =>
    map.set(key, (map.get(key) ?? new Set<string>()).add(component));

  const addUse = (key: string, use: Use) => {
    const list = model.uses.get(key) ?? [];
    // The contents of a component can repeat its own datasource; that adds nothing.
    const known = list.some(
      (u) => u.component === use.component && u.dataSource === use.dataSource && (u.isDatasource || u.field === use.field),
    );
    if (!known) model.uses.set(key, [...list, use]);
  };

  const fields = (node: unknown, component: string, dataSource: string, trail: string[], depth: number): void => {
    if (depth > MAX_DEPTH) return;
    if (Array.isArray(node)) {
      for (const n of node) fields(n, component, dataSource, trail, depth + 1);
      return;
    }
    if (!isObj(node)) return;
    const id = node.id ?? node.itemId;
    // An expanded item carries its own fields; a link value ({ href, id }) does not.
    if (isGuid(id) && (isObj(node.fields) || node.itemId !== undefined)) {
      track(model.items, normalizeId(id), component);
      if (isObj(node.fields)) track(model.copies, normalizeId(id), canonical(node.fields));
      addUse(normalizeId(id), { component, dataSource, isDatasource: false, field: trail.join("/") });
    }
    for (const [key, value] of Object.entries(node)) {
      fields(value, component, dataSource, WRAPPERS.has(key) ? trail : [...trail, key], depth + 1);
    }
  };

  /**
   * The result of a component's GraphQL query. Queries can rename everything, so
   * items are recognised by their shape: an ID, or fields with a value.
   */
  const queryResult = (node: unknown, component: string, dataSource: string, trail: string[], key: string, depth: number): void => {
    if (depth > MAX_DEPTH || NOT_CONTENT.has(key)) return;
    if (Array.isArray(node)) {
      for (const n of node) queryResult(n, component, dataSource, trail, key, depth + 1);
      return;
    }
    if (!isObj(node)) return;
    // Field values, which can hold expanded items.
    if (key === "jsonValue") return fields(node, component, dataSource, trail, depth);
    const own = OWN.has(key) && trail.length === 0;
    const isField = "jsonValue" in node || "value" in node;
    const hasFields = !isField && Object.values(node).some((v) => isObj(v) && ("jsonValue" in v || "value" in v));
    const isLink = "href" in node || "src" in node || "linktype" in node;
    if (!own && !isLink && isGuid(node.id)) {
      const id = normalizeId(node.id);
      track(model.items, id, component);
      track(model.copies, id, canonical(node));
      model.queried.add(id);
      addUse(id, { component, dataSource, isDatasource: false, field: trail.join("/") });
    } else if (!own && hasFields && depth > 0) {
      model.unidentified.add([component, ...trail].join(" › "));
    }
    for (const [name, value] of Object.entries(node)) {
      const next = WRAPPERS.has(name) || name === "data" ? trail : [...trail, name];
      queryResult(value, component, dataSource, next, name, depth + 1);
    }
  };

  const placeholders = (node: unknown, depth: number): void => {
    if (!isObj(node) || depth > MAX_DEPTH) return;
    for (const [placeholder, list] of Object.entries(node)) {
      if (!Array.isArray(list)) continue;
      for (const c of list) {
        if (!isObj(c)) continue;
        const name = typeof c.componentName === "string" ? c.componentName : "Component";
        const ds = typeof c.dataSource === "string" ? c.dataSource.trim() : "";
        if (isGuid(c.uid)) {
          const uid = normalizeId(c.uid);
          const params: Record<string, string> = {};
          if (isObj(c.params)) {
            for (const [key, value] of Object.entries(c.params)) {
              if (["string", "number", "boolean"].includes(typeof value)) params[key] = String(value);
            }
          }
          model.components.set(uid, {
            uid,
            name,
            placeholder: placeholder.split("/").pop() || placeholder,
            placeholderKey: placeholder,
            dataSource: GUID.test(ds) ? normalizeId(ds) : ds,
            params,
            content: canonical(c.fields),
          });
        }
        const source = GUID.test(ds) ? normalizeId(ds) : ds;
        const isPath = ds.startsWith("local:") || ds.startsWith("/sitecore/");
        if (GUID.test(ds)) track(model.items, source, name);
        else if (isPath) track(model.paths, ds, name);
        if (GUID.test(ds) || isPath) addUse(source, { component: name, dataSource: source, isDatasource: true, field: "" });
        // Contents of a GraphQL query have one key, "data"; other contents have the datasource's field names.
        if (isObj(c.fields) && isObj(c.fields.data) && Object.keys(c.fields).length === 1) {
          queryResult(c.fields.data, name, source, [], "data", 0);
        } else fields(c.fields, name, source, [], depth + 1);
        placeholders(c.placeholders, depth + 1);
      }
    }
  };

  if (route) {
    if (isGuid(route.itemId)) {
      model.routeId = normalizeId(route.itemId);
      track(model.items, model.routeId, "Page");
    }
    fields(route.fields, "Page", "", [], 0);
    placeholders(route.placeholders, 0);
  }
  return model;
}
