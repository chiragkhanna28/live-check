import { type Api, GraphQLError, type Query } from "./api.ts";
import { type EdgeField, type FieldDifference, diffFields, normalizeValue } from "./compare.ts";
import { type ComponentChanges, NO_CHANGES, compareComponents, countChanges, originOf, publishStep } from "./components.ts";
import { sameWords } from "./display.ts";
import { type LayoutModel, type Use, isGuid, normalizeId, readLayout, routePathFor } from "./layout.ts";
import {
  type AuthoringFacts,
  type EdgeState,
  type Status,
  type Verdict,
  decide,
  itemRestriction,
  parseSitecoreDate,
  versionRestriction,
  worst,
} from "./verdict.ts";

/**
 * Checks one page in one language: every item the page uses (the page itself,
 * datasources and the items they expand) is looked up in authoring, on Edge
 * preview and on Edge live. Independent of the publishing mode.
 */
export interface PageRef {
  id: string;
  name: string;
  siteName: string;
  homeId: string;
}
export interface ItemResult extends Verdict {
  id: string;
  name: string;
  path: string;
  isPage: boolean;
  components: string[];
  /** Where the page uses it, in page order. Empty when that is not known. */
  uses: Use[];
  differences: FieldDifference[];
  /** The words match; only formatting, links or markup differ. */
  formattingOnly: boolean;
}
export interface PageResult {
  page: PageRef & { path: string };
  language: string;
  checkedAt: string;
  status: Status;
  items: ItemResult[];
  components: ComponentChanges;
  /** Why component changes are not live, when publishing the page now would not help. */
  componentsHeldBy?: string;
  /** Whatever could not be checked; never silently dropped. */
  notes: string[];
}

const BATCH = 10;
const MAX_ITEMS = 200;

const chunks = <T>(list: T[]) =>
  Array.from({ length: Math.ceil(list.length / BATCH) }, (_, i) => list.slice(i * BATCH, (i + 1) * BATCH));

/** Standard fields, read with the documented single-field read `field(name:)`. */
const ANCESTOR_FIELDS = { never: "__Never publish", pub: "__Publish", unpub: "__Unpublish" };
const FACT_FIELDS = {
  ...ANCESTOR_FIELDS,
  updated: "__Updated",
  hide: "__Hide version",
  from: "__Valid from",
  to: "__Valid to",
  state: "__Workflow state",
};

type RawField = { value: string | null } | null;
type RawItem = { itemId: string; name: string; path: string; fields?: unknown; final?: RawField } & Partial<
  Record<keyof typeof FACT_FIELDS, RawField>
>;

const aliases = (fields: Record<string, string>) =>
  Object.entries(fields)
    .map(([alias, name]) => `${alias}: field(name: "${name}") { value }`)
    .join(" ");

/** Aliased `item` lookups by ID or path, BATCH per request. Keys of a failed request are left out of the map. */
async function authoringItems(
  api: Api,
  keys: string[],
  language: string,
  body: string,
  onError: (e: Error) => void,
): Promise<Map<string, RawItem | null>> {
  const out = new Map<string, RawItem | null>();
  await Promise.all(
    chunks([...new Set(keys)]).map(async (chunk) => {
      const variables: Record<string, unknown> = { lang: language };
      const defs = chunk.map((key, i) => {
        variables[`k${i}`] = key;
        return `$k${i}: ${key.startsWith("/") ? "String" : "ID"}!`;
      });
      const parts = chunk.map((key, i) => {
        const by = key.startsWith("/") ? "path" : "itemId";
        return `k${i}: item(where: { ${by}: $k${i}, language: $lang }) { itemId name path ${body} }`;
      });
      try {
        const data = await api.authoring<Record<string, RawItem | null>>(
          `query Items($lang: String!, ${defs.join(", ")}) { ${parts.join(" ")} }`,
          variables,
        );
        chunk.forEach((key, i) => out.set(key, data[`k${i}`] ?? null));
      } catch (e) {
        onError(e as Error);
      }
    }),
  );
  return out;
}

const isOn = (f: RawField | undefined) => f?.value === "1";

async function readFacts(api: Api, ids: string[], language: string, now: Date, fail: (what: string, e: Error) => void) {
  // `fields` is null when the item has no version in the language (confirmed in Content Hub Asset Usage).
  const raw = await authoringItems(
    api,
    ids,
    language,
    `fields(ownFields: false, excludeStandardFields: true) { pageInfo { hasNextPage } } ${aliases(FACT_FIELDS)}`,
    (e) => fail("Publishing settings", e),
  );
  const found = [...raw.values()].filter((i): i is RawItem => Boolean(i));

  // Restrictions on a parent also stop its children. Parents below /sitecore/content only.
  const parentPaths = (path: string) => {
    const parts = path.split("/");
    return Array.from({ length: Math.max(0, parts.length - 4) }, (_, i) => parts.slice(0, i + 4).join("/")).reverse();
  };
  const stateIds = found.map((i) => i.state?.value).filter(isGuid).map(normalizeId);
  const [states, parents] = await Promise.all([
    authoringItems(api, stateIds, "en", 'final: field(name: "Final") { value }', (e) => fail("Workflow state", e)),
    authoringItems(api, found.flatMap((i) => parentPaths(i.path)), language, aliases(ANCESTOR_FIELDS), (e) =>
      fail("Parent publishing settings", e),
    ),
  ]);

  const facts = new Map<string, AuthoringFacts | null>();
  for (const [id, item] of raw) {
    if (!item) {
      facts.set(id, null);
      continue;
    }
    const stateId = item.state?.value;
    const state = isGuid(stateId) ? states.get(normalizeId(stateId)) : undefined;
    if (isGuid(stateId) && state === null) fail("Workflow state", new Error("not found, or you don't have access"));
    const f: AuthoringFacts = {
      name: item.name,
      path: item.path,
      hasVersion: item.fields !== null,
      updated: item.updated?.value ?? undefined,
      neverPublish: isOn(item.never),
      hideVersion: isOn(item.hide),
      publishFrom: parseSitecoreDate(item.pub?.value),
      publishTo: parseSitecoreDate(item.unpub?.value),
      validFrom: parseSitecoreDate(item.from?.value),
      validTo: parseSitecoreDate(item.to?.value),
      workflow: state ? { state: state.name, final: isOn(state.final) } : null,
    };
    for (const path of parentPaths(item.path)) {
      const parent = parents.get(path);
      if (!parent) continue;
      const from = parseSitecoreDate(parent.pub?.value);
      const to = parseSitecoreDate(parent.unpub?.value);
      const reason = isOn(parent.never)
        ? "publishing is turned off."
        : from && from > now
          ? "its publishing period hasn't started."
          : to && to <= now
            ? "its publishing period has ended."
            : undefined;
      if (reason) {
        f.blockedBy = { path, reason };
        break;
      }
    }
    facts.set(id, f);
  }
  return facts;
}

interface EdgeItem {
  id: string;
  fields?: EdgeField[] | null;
  updated?: { value: string | null } | null;
}
/** Richest first. A simpler shape is used only when the endpoint rejects the query itself. */
const EDGE_SHAPES = [
  'id fields(ownFields: false) { name value } updated: field(name: "__Updated") { value }',
  'id updated: field(name: "__Updated") { value }',
  "id",
];

async function edgeItems(query: Query, ids: string[], language: string, onError: (e: Error) => void) {
  const out = new Map<string, EdgeItem | null>();
  const read = async (chunk: string[], shape: number): Promise<void> => {
    const variables: Record<string, unknown> = { lang: language };
    chunk.forEach((id, i) => (variables[`p${i}`] = id));
    const defs = chunk.map((_, i) => `$p${i}: String!`).join(", ");
    const parts = chunk.map((_, i) => `i${i}: item(path: $p${i}, language: $lang) { ${EDGE_SHAPES[shape]} }`);
    try {
      const data = await query<Record<string, EdgeItem | null>>(
        `query Items($lang: String!, ${defs}) { ${parts.join(" ")} }`,
        variables,
      );
      chunk.forEach((id, i) => out.set(id, data[`i${i}`] ?? null));
    } catch (e) {
      if (e instanceof GraphQLError && /complex/i.test(e.message) && chunk.length > 1) {
        // Too complex: the same data for fewer items.
        const half = Math.ceil(chunk.length / 2);
        await Promise.all([read(chunk.slice(0, half), shape), read(chunk.slice(half), shape)]);
      } else if (e instanceof GraphQLError && shape + 1 < EDGE_SHAPES.length) await read(chunk, shape + 1);
      else onError(e as Error);
    }
  };
  await Promise.all(chunks(ids).map((chunk) => read(chunk, 0)));
  return out;
}

/** The page's layout, or null when the endpoint has no such page. */
async function findLayout(query: Query, siteName: string, routePath: string, language: string, pageId: string) {
  // Names with spaces are usually served with hyphens; try the plain path first.
  for (const route of new Set([routePath, routePath.replace(/ /g, "-")])) {
    const data = await query<{ layout: { item: { rendered: unknown } | null } | null }>(
      `query PageLayout($site: String!, $routePath: String!, $language: String!) {
        layout(site: $site, routePath: $routePath, language: $language) { item { rendered } }
      }`,
      { site: siteName, routePath: route, language },
    );
    const rendered = data.layout?.item?.rendered;
    if (!rendered) continue;
    const model = readLayout(typeof rendered === "string" ? JSON.parse(rendered) : rendered);
    // Another page (e.g. not found) can answer for a route; accept only this one.
    if (!model.routeId || model.routeId === pageId) return model;
  }
  return null;
}

/** The page's own presentation details; undefined when they can't be read. */
async function readPageLayoutFields(api: Api, pageId: string, language: string): Promise<string | undefined> {
  try {
    const { item } = await api.authoring<{ item: { shared: RawField; final: RawField } | null }>(
      `query PageLayoutFields($id: ID!, $lang: String!) { item(where: { itemId: $id, language: $lang }) {
        shared: field(name: "__Renderings") { value } final: field(name: "__Final Renderings") { value } } }`,
      { id: pageId, lang: language },
    );
    return item ? `${item.shared?.value ?? ""}\n${item.final?.value ?? ""}` : undefined;
  } catch {
    // Only the wording of the next step depends on this.
    return undefined;
  }
}

/**
 * Preview and live can serialize a value differently. When the value stored in
 * authoring equals live, the field is published, so it is not a difference.
 */
async function confirmDifferences(
  api: Api,
  diffs: Map<string, FieldDifference[]>,
  language: string,
  fail: (what: string, e: Error) => void,
) {
  const all = [...diffs].flatMap(([id, list]) => list.map((d) => ({ id, d })));
  await Promise.all(
    chunks(all).map(async (chunk) => {
      const variables: Record<string, unknown> = { lang: language };
      const defs: string[] = [];
      const parts = chunk.map(({ id, d }, i) => {
        variables[`k${i}`] = id;
        variables[`n${i}`] = d.field;
        defs.push(`$k${i}: ID!, $n${i}: String!`);
        return `k${i}: item(where: { itemId: $k${i}, language: $lang }) { stored: field(name: $n${i}) { value } }`;
      });
      try {
        const data = await api.authoring<Record<string, { stored: RawField } | null>>(
          `query Stored($lang: String!, ${defs.join(", ")}) { ${parts.join(" ")} }`,
          variables,
        );
        chunk.forEach(({ id, d }, i) => {
          const stored = data[`k${i}`]?.stored?.value;
          if (typeof stored !== "string" || normalizeValue(stored) !== normalizeValue(d.live)) return;
          diffs.set(id, (diffs.get(id) ?? []).filter((x) => x !== d));
        });
      } catch (e) {
        fail("Stored field values", e as Error);
      }
    }),
  );
}

export async function checkPage(api: Api, page: PageRef, language: string, now = new Date()): Promise<PageResult> {
  const notes = new Set<string>();
  const fail = (what: string, e: Error) => notes.add(`${what} could not be read: ${e.message}`);
  const pageId = normalizeId(page.id);
  const homeId = normalizeId(page.homeId);

  let readError: Error | undefined;
  const summary = await authoringItems(api, [pageId, homeId], language, "", (e) => (readError = e));
  if (readError) throw readError;
  const self = summary.get(pageId);
  if (!self) throw new Error("This page was not found in authoring. Check that you have access to it.");
  const home = summary.get(homeId);
  const routePath = home ? routePathFor(self.path, home.path) : undefined;

  let latest: LayoutModel | null = null;
  let live: LayoutModel | null = null;
  let liveRead = false;
  if (!routePath) notes.add("The page is outside the site's home page, so its components could not be listed.");
  else {
    const [a, b] = await Promise.allSettled([
      findLayout(api.preview, page.siteName, routePath, language, pageId),
      findLayout(api.live, page.siteName, routePath, language, pageId),
    ]);
    if (a.status === "fulfilled") {
      latest = a.value;
      if (!latest) notes.add("The latest page layout was not found, so items on new components could not be listed.");
    } else fail("Latest page layout", a.reason as Error);
    if (b.status === "fulfilled") {
      live = b.value;
      liveRead = true;
    } else fail("Live page layout", b.reason as Error);
  }

  // Every item used by the latest or the live page.
  const used = new Map<string, Set<string>>([[pageId, new Set(["Page"])]]);
  const add = (id: string, components: Iterable<string>) => {
    const set = used.get(id) ?? new Set<string>();
    for (const c of components) set.add(c);
    used.set(id, set);
  };
  const uses = new Map<string, Use[]>();
  const addUses = (id: string, list: Use[]) => {
    const known = uses.get(id) ?? [];
    const isNew = (u: Use) =>
      !known.some((x) => x.component === u.component && x.dataSource === u.dataSource && x.field === u.field);
    uses.set(id, [...known, ...list.filter(isNew)]);
  };
  const pathUses = new Map<string, Use[]>();
  const paths = new Map<string, Set<string>>();
  for (const model of [latest, live]) {
    model?.uses.forEach((found, key) => {
      // "Live only" is known only when the latest page was read too.
      const list = model === live && latest ? found.map((u) => ({ ...u, liveOnly: true })) : found;
      if (!model.paths.has(key)) return addUses(key, list);
      const path = key.startsWith("local:") ? `${self.path}${key.slice("local:".length)}` : key;
      pathUses.set(path, [...(pathUses.get(path) ?? []), ...list]);
    });
    model?.items.forEach((components, id) => add(id, components));
    model?.paths.forEach((components, ds) => {
      const path = ds.startsWith("local:") ? `${self.path}${ds.slice("local:".length)}` : ds;
      paths.set(path, new Set([...(paths.get(path) ?? []), ...components]));
    });
  }
  if (paths.size > 0) {
    const resolved = await authoringItems(api, [...paths.keys()], language, "", (e) => fail("Datasource paths", e));
    for (const [path, components] of paths) {
      const item = resolved.get(path);
      if (item) {
        add(normalizeId(item.itemId), components);
        addUses(normalizeId(item.itemId), pathUses.get(path) ?? []);
      } else notes.add(`The datasource ${path} was not found in authoring.`);
    }
  }
  let ids = [...used.keys()];
  if (ids.length > MAX_ITEMS) {
    notes.add(`The page uses ${ids.length} items; the first ${MAX_ITEMS} were checked.`);
    ids = ids.slice(0, MAX_ITEMS);
  }

  const [facts, previewItems, liveItems] = await Promise.all([
    readFacts(api, ids, language, now, fail),
    edgeItems(api.preview, ids, language, (e) => fail("Latest item content", e)),
    edgeItems(api.live, ids, language, (e) => fail("Live item content", e)),
  ]);

  const diffs = new Map<string, FieldDifference[]>();
  for (const id of ids) {
    const p = previewItems.get(id);
    const l = liveItems.get(id);
    if (p?.fields && l?.fields) diffs.set(id, diffFields(p.fields, l.fields));
  }
  await confirmDifferences(api, diffs, language, fail);

  const items = ids.map((id): ItemResult => {
    const f = facts.get(id);
    const l = liveItems.get(id);
    const state: EdgeState = l === undefined ? undefined : { exists: l !== null, updated: l?.updated?.value ?? undefined };
    const differences = diffs.get(id);
    const formattingOnly = Boolean(differences?.length) && (differences ?? []).every((d) => sameWords(d.live, d.latest));
    const verdict = decide({ facts: f, live: state, differences, language, now });
    if (formattingOnly && verdict.status === "changed") {
      verdict.reason = "The words are the same on the live site, but a formatting or link change is not live yet.";
    }
    return {
      ...verdict,
      id,
      name: f?.name ?? (id === pageId ? page.name : id),
      path: f?.path ?? "",
      isPage: id === pageId,
      components: [...(used.get(id) ?? [])],
      uses: uses.get(id) ?? [],
      differences: differences ?? [],
      formattingOnly,
    };
  });

  // Component changes need both layouts; an unreadable one proves nothing.
  const components = latest && live ? compareComponents(latest, live) : NO_CHANGES;
  const pageFacts = facts.get(pageId);
  const heldBy = pageFacts ? (itemRestriction(pageFacts, now) ?? versionRestriction(pageFacts, now)) : undefined;

  const pageItem = items.find((i) => i.isPage);
  // Component settings are part of the page, so a page with such changes is not up to date.
  if (pageItem && countChanges(components) > 0 && (pageItem.status === "live" || pageItem.status === "changed")) {
    const origin = originOf(components, await readPageLayoutFields(api, pageId, language));
    const alsoFields = pageItem.status === "changed";
    pageItem.status = heldBy ? "waiting" : "changed";
    pageItem.reason = heldBy
      ? `${heldBy} Visitors still see the old version of the page.`
      : `${alsoFields ? `${pageItem.reason} ` : ""}Visitors don't see your latest component changes on this page.`;
    pageItem.next = heldBy
      ? "Resolve this first, then publish the page."
      : alsoFields && origin === "design"
        ? publishStep("unsure", language)
        : publishStep(origin, language);
    pageItem.formattingOnly = false;
  }
  if (liveRead && latest && !live && (pageItem?.status === "live" || pageItem?.status === "changed")) {
    notes.add(
      "The page item is on Experience Edge, but the live site returned no page at its route. Publish the page again, then check its URL.",
    );
  }
  // A page without a version in this language isn't there; its shared datasources don't change that.
  let status: Status =
    pageItem?.status === "no-version"
      ? "no-version"
      : worst(items.map((i) => i.status).filter((s) => s !== "no-version"));
  if (countChanges(components) > 0 && status !== "no-version") status = worst([status, heldBy ? "waiting" : "changed"]);
  // Anything left unread must not look like a clean result.
  if (status === "live" && (notes.size > 0 || !latest || !live)) status = "unknown";

  return {
    page: { ...page, id: pageId, path: self.path },
    language,
    checkedAt: now.toISOString(),
    status,
    items,
    components,
    componentsHeldBy: countChanges(components) > 0 ? heldBy : undefined,
    notes: [...notes],
  };
}
