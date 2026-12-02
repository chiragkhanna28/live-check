import type { Api, Query } from "./api.ts";
import { type FieldDifference, diffFields, normalizeValue } from "./compare.ts";
import { type ComponentChanges, NO_CHANGES, compareComponents, countChanges, originOf, publishStep } from "./components.ts";
import { readableName, sameWords } from "./display.ts";
import { type LayoutModel, type Use, isGuid, normalizeId, readLayout, routePathFor } from "./layout.ts";
import { type RawField, type Reads, chunks, createReads } from "./reads.ts";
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
  /** On Experience Edge live in some version. Undefined: could not be read. */
  onLive?: boolean;
  /** Workflow state of the latest version, when that state is not final. */
  draftState?: string;
  /** Where the page uses it, in page order. Empty when that is not known. */
  uses: Use[];
  differences: FieldDifference[];
  /** The words match; only formatting, links or markup differ. */
  formattingOnly: boolean;
}
export interface PageResult {
  page: PageRef & { path: string; /** Path of the site that holds the page. */ sitePath?: string };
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

const MAX_ITEMS = 200;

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

type FactItem = { itemId: string; name: string; path: string; fields?: unknown } & Partial<
  Record<keyof typeof FACT_FIELDS, RawField>
>;

const aliases = (fields: Record<string, string>) =>
  Object.entries(fields)
    .map(([alias, name]) => `${alias}: field(name: "${name}") { value }`)
    .join(" ");

const isOn = (f: RawField | undefined) => f?.value === "1";

/** Parents of an item, nearest first, from the site collection's children down. */
const parentPaths = (path: string) => {
  const parts = path.split("/");
  return Array.from({ length: Math.max(0, parts.length - 4) }, (_, i) => parts.slice(0, i + 4).join("/")).reverse();
};

export async function readFacts(reads: Reads, ids: string[], language: string, now: Date, fail: (what: string, e: Error) => void) {
  // `fields` is null when the item has no version in the language (confirmed in Content Hub Asset Usage).
  const body = `fields(ownFields: false, excludeStandardFields: true) { pageInfo { hasNextPage } } ${aliases(FACT_FIELDS)}`;
  const raw = (await reads.authoring(language, body).many(ids, (e) => fail("Publishing settings", e))) as Map<string, FactItem | null>;
  const found = [...raw.values()].filter((i): i is FactItem => Boolean(i));

  // Restrictions on a parent also stop its children. Parents below /sitecore/content only.
  const stateIds = found.map((i) => i.state?.value).filter(isGuid).map(normalizeId);
  const [states, parents] = (await Promise.all([
    reads.authoring("en", 'final: field(name: "Final") { value }').many(stateIds, (e) => fail("Workflow state", e)),
    reads
      .authoring(language, aliases(ANCESTOR_FIELDS))
      .many(found.flatMap((i) => parentPaths(i.path)), (e) => fail("Parent publishing settings", e)),
  ])) as [Map<string, (FactItem & { final?: RawField }) | null>, Map<string, FactItem | null>];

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

/** The copies of an item in a layout. */
const copiesOf = (model: LayoutModel, id: string) =>
  [...(model.copies.get(id) ?? [])].sort().join("\n");

/**
 * An item picked in a field (Droplink, Multilist and so on) is copied into the
 * layout, and that copy is what visitors get: it is there even when the item
 * itself was never published. So the copy decides, not the item.
 */
function decideByCopy(verdict: Verdict, id: string, latest: LayoutModel | null, live: LayoutModel | null, language: string): Verdict {
  if (!latest || !live?.copies.has(id) || !["not-published", "changed", "live"].includes(verdict.status)) return verdict;
  // The component changed from plain fields to a query, or back: the two can't be compared.
  if (latest.items.has(id) && latest.queried.has(id) !== live.queried.has(id)) return verdict;
  if (!latest.copies.has(id)) {
    return {
      status: "changed",
      reason: "Visitors still see this item, but it is no longer picked in your latest version.",
      next: `Publish the content it was picked in, in ${language}.`,
    };
  }
  // Edge reads a queried item on request: its own status and differences say more than its copy.
  if (live.queried.has(id) && verdict.status !== "live") return verdict;
  if (copiesOf(latest, id) === copiesOf(live, id)) {
    return { status: "live", reason: "The live page delivers the latest version of this item.", next: "" };
  }
  return {
    status: "changed",
    reason: "The live page delivers an older version of this item.",
    next: live.queried.has(id)
      ? `Publish this item in ${language}.`
      : `Publish this item and the content it is picked in, in ${language}.`,
  };
}

const MEDIA_ID = /mediaid="(\{?[0-9a-f-]{32,36}\}?)"/gi;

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

/** `reads`: shared by the pages of one run, so they share requests. */
export async function checkPage(
  api: Api,
  page: PageRef,
  language: string,
  now = new Date(),
  reads: Reads = createReads(api),
): Promise<PageResult> {
  const notes = new Set<string>();
  const fail = (what: string, e: Error) => notes.add(`${what} could not be read: ${e.message}`);
  const pageId = normalizeId(page.id);
  const homeId = normalizeId(page.homeId);

  let readError: Error | undefined;
  const summary = await reads.authoring(language, "").many([pageId, homeId], (e) => (readError = e));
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
    const resolved = await reads.authoring(language, "").many([...paths.keys()], (e) => fail("Datasource paths", e));
    for (const [path, components] of paths) {
      const item = resolved.get(path);
      if (item) {
        add(normalizeId(item.itemId), components);
        addUses(normalizeId(item.itemId), pathUses.get(path) ?? []);
      } else notes.add(`The datasource ${path} was not found in authoring.`);
    }
  }
  for (const place of new Set([latest, live].flatMap((m) => [...(m?.unidentified ?? [])]))) {
    notes.add(`Items in "${place}" could not be checked, because the component's GraphQL query doesn't return their IDs.`);
  }
  let ids = [...used.keys()];
  if (ids.length > MAX_ITEMS) {
    notes.add(`The page uses ${ids.length} items; the first ${MAX_ITEMS} were checked.`);
    ids = ids.slice(0, MAX_ITEMS);
  }

  const [facts, previewItems, liveItems] = await Promise.all([
    readFacts(reads, ids, language, now, fail),
    reads.edge("preview", language).many(ids, (e) => fail("Latest item content", e)),
    reads.edge("live", language).many(ids, (e) => fail("Live item content", e)),
  ]);

  const diffs = new Map<string, FieldDifference[]>();
  for (const id of ids) {
    const p = previewItems.get(id);
    const l = liveItems.get(id);
    if (p?.fields && l?.fields) diffs.set(id, diffFields(p.fields, l.fields));
  }
  await confirmDifferences(api, diffs, language, fail);

  // Images are items of their own: content can be live while its image is not.
  const media = new Map<string, Use[]>();
  for (const id of ids) {
    for (const { name, value } of previewItems.get(id)?.fields ?? []) {
      if (name.startsWith("__")) continue;
      for (const [, mediaId] of (value ?? "").matchAll(MEDIA_ID)) {
        const key = normalizeId(mediaId as string);
        const places = (uses.get(id) ?? []).map((u) => ({ ...u, isDatasource: false, field: u.field ? `${u.field}/${name}` : name }));
        const page: Use = { component: "Page", dataSource: "", isDatasource: false, field: name };
        media.set(key, [...(media.get(key) ?? []), ...(id === pageId ? [page] : places)]);
      }
    }
  }
  const [liveMedia, mediaFacts] = await Promise.all([
    reads.onLive(language).many([...media.keys()], (e) => fail("Live images", e)),
    reads.authoring(language, "").many([...media.keys()], (e) => fail("Images", e)),
  ]);
  const mediaItems = [...media].map(([id, mediaUses]): ItemResult => {
    const isLive = liveMedia.get(id);
    const item = mediaFacts.get(id);
    const verdict: Verdict =
      isLive === undefined || (isLive === null && !item)
        ? { status: "unknown", reason: "This image could not be checked.", next: "Run the check again." }
        : isLive
          ? { status: "live", reason: "The image is on the live site.", next: "" }
          : { status: "not-published", reason: "Visitors can't see this image: it is not on the live site yet.", next: `Publish this item in ${language}.` };
    return {
      ...verdict,
      id,
      name: item?.name ?? id,
      path: item?.path ?? "",
      isPage: false,
      components: [...new Set(mediaUses.map((u) => u.component))],
      uses: mediaUses.filter((u, i) => mediaUses.findIndex((x) => JSON.stringify(x) === JSON.stringify(u)) === i),
      onLive: isLive === undefined ? undefined : isLive !== null,
      differences: [],
      formattingOnly: false,
    };
  });

  const contentItems = ids.map((id): ItemResult => {
    const f = facts.get(id);
    const l = liveItems.get(id);
    const state: EdgeState = l === undefined ? undefined : { exists: l !== null, updated: l?.updated?.value ?? undefined };
    const differences = diffs.get(id);
    const formattingOnly = Boolean(differences?.length) && (differences ?? []).every((d) => sameWords(d.live, d.latest));
    const own = decide({ facts: f, live: state, differences, language, now });
    const places = uses.get(id) ?? [];
    const picked = id !== pageId && places.length > 0 && places.every((u) => !u.isDatasource);
    const verdict = picked ? decideByCopy(own, id, latest, live, language) : own;
    const copied = picked && Boolean(live?.copies.has(id));
    if (verdict === own && formattingOnly && verdict.status === "changed") {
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
      onLive: copied ? true : l === undefined ? undefined : l !== null,
      draftState: f?.workflow && !f.workflow.final ? f.workflow.state : undefined,
      // The item's own fields say nothing about the copy that visitors get.
      differences: verdict === own ? (differences ?? []) : [],
      formattingOnly: verdict === own && formattingOnly,
    };
  });
  const items = [...contentItems, ...mediaItems];

  // Last line of defence: what live delivers must be explained. A component that differs while every
  // item it uses looks up to date means that something was not recognised.
  for (const [uid, a] of latest?.components ?? []) {
    const b = live?.components.get(uid);
    if (!b || a.content === b.content) continue;
    const sources = new Set([a.dataSource, b.dataSource]);
    const explained = items.some(
      (i) =>
        i.status !== "live" &&
        i.status !== "no-version" &&
        i.uses.some((u) => u.component === a.name && sources.has(u.dataSource)),
    );
    const moved = a.name !== b.name || a.dataSource !== b.dataSource;
    if (explained || moved) continue;
    notes.add(
      `The live page delivers different content for the ${readableName(a.name)} component, and no item explains it. Its rendering may not be published, or a page or datasource may need a republish.`,
    );
  }
  // Images inside rich text are not items in a field, so they can't be checked one by one.
  const withImages = ids.filter((id) =>
    previewItems.get(id)?.fields?.some((x) => !x.name.startsWith("__") && /<img\b/i.test(x.value ?? "")),
  );
  for (const id of withImages) {
    notes.add(`Images inside rich text of "${facts.get(id)?.name ?? id}" are not checked.`);
  }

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
    page: { ...page, id: pageId, path: self.path, sitePath: home?.path.split("/").slice(0, -1).join("/") },
    language,
    checkedAt: now.toISOString(),
    status,
    items,
    components,
    componentsHeldBy: countChanges(components) > 0 ? heldBy : undefined,
    notes: [...notes],
  };
}
