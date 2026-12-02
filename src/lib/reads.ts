import { type Api, GraphQLError, type Query } from "./api.ts";
import type { EdgeField } from "./compare.ts";

/**
 * Item reads, batched and remembered. Pages that are checked together share
 * requests, and an item used by many pages (a datasource, a parent, a workflow
 * state) is read once. Make new reads for every run, so a check never shows
 * content from an earlier one.
 */
export type RawField = { value: string | null } | null;
export type RawItem = { itemId: string; name: string; path: string; fields?: unknown } & Record<string, unknown>;
export interface EdgeItem {
  id: string;
  fields?: EdgeField[] | null;
  updated?: { value: string | null } | null;
}

export const BATCH = 10;
/** Experience Edge counts nesting over the whole query (at most 15): five items with fields fit, ten don't. */
const EDGE_BATCH = 5;
/** One page: too short to notice. */
const WINDOW_MS = 8;
/** A scan: long enough to fill a batch, as the pages of a scan finish their layouts at different moments. */
export const SCAN_WINDOW_MS = 600;

export const chunks = <T>(list: T[]) =>
  Array.from({ length: Math.ceil(list.length / BATCH) }, (_, i) => list.slice(i * BATCH, (i + 1) * BATCH));

/** Answer per key: the item, null when it isn't there, or the error of the request. */
type Answers<T> = Map<string, T | null | Error>;

export class Loader<T> {
  private readonly cache = new Map<string, Promise<T | null>>();
  private queue: { key: string; resolve: (v: T | null) => void; reject: (e: Error) => void }[] = [];
  private timer: ReturnType<typeof setTimeout> | undefined;
  private readonly read: (keys: string[]) => Promise<Answers<T>>;

  private readonly windowMs: number;
  private readonly size: number;

  constructor(read: (keys: string[]) => Promise<Answers<T>>, windowMs = WINDOW_MS, size = BATCH) {
    this.size = size;
    this.windowMs = windowMs;
    this.read = read;
  }

  load(key: string): Promise<T | null> {
    const known = this.cache.get(key);
    if (known) return known;
    const promise = new Promise<T | null>((resolve, reject) => {
      this.queue.push({ key, resolve, reject });
      if (this.queue.length >= this.size) this.send();
      else this.timer ??= setTimeout(() => this.send(), this.windowMs);
    });
    // A failed read may be tried again.
    promise.catch(() => this.cache.delete(key));
    this.cache.set(key, promise);
    return promise;
  }

  /** Keys of a failed request are left out; every request's error is reported once. */
  async many(keys: string[], onError: (e: Error) => void): Promise<Map<string, T | null>> {
    const unique = [...new Set(keys)];
    const results = await Promise.allSettled(unique.map((key) => this.load(key)));
    const out = new Map<string, T | null>();
    const errors = new Set<Error>();
    results.forEach((r, i) => {
      if (r.status === "fulfilled") out.set(unique[i] as string, r.value);
      else errors.add(r.reason as Error);
    });
    errors.forEach(onError);
    return out;
  }

  private send() {
    clearTimeout(this.timer);
    this.timer = undefined;
    const batch = this.queue.splice(0, this.size);
    if (batch.length === 0) return;
    this.read(batch.map((b) => b.key)).then(
      (answers) => {
        for (const { key, resolve, reject } of batch) {
          const value = answers.get(key);
          if (value instanceof Error) reject(value);
          else resolve(value ?? null);
        }
      },
      (e: Error) => batch.forEach((b) => b.reject(e)),
    );
  }
}

/** Aliased `item` lookups by ID or path. */
async function readAuthoring(api: Api, keys: string[], language: string, body: string): Promise<Answers<RawItem>> {
  const variables: Record<string, unknown> = { lang: language };
  const defs = keys.map((key, i) => {
    variables[`k${i}`] = key;
    return `$k${i}: ${key.startsWith("/") ? "String" : "ID"}!`;
  });
  const parts = keys.map((key, i) => {
    const by = key.startsWith("/") ? "path" : "itemId";
    return `k${i}: item(where: { ${by}: $k${i}, language: $lang }) { itemId name path ${body} }`;
  });
  try {
    const data = await api.authoring<Record<string, RawItem | null>>(
      `query Items($lang: String!, ${defs.join(", ")}) { ${parts.join(" ")} }`,
      variables,
    );
    return new Map(keys.map((key, i) => [key, data[`k${i}`] ?? null]));
  } catch (e) {
    // One item that can't be read must not hide the others, which can belong to other pages.
    if (!(e instanceof GraphQLError) || keys.length === 1) return new Map(keys.map((key) => [key, e as Error]));
    const half = Math.ceil(keys.length / 2);
    const answers = await Promise.all([
      readAuthoring(api, keys.slice(0, half), language, body),
      readAuthoring(api, keys.slice(half), language, body),
    ]);
    return new Map(answers.flatMap((a) => [...a]));
  }
}

/** Richest first. A simpler shape is used only when the endpoint rejects the query itself. */
const EDGE_SHAPES = [
  'id fields(ownFields: false) { name value } updated: field(name: "__Updated") { value }',
  'id updated: field(name: "__Updated") { value }',
  "id",
];

async function readEdge(query: Query, keys: string[], language: string, shape: number): Promise<Answers<EdgeItem>> {
  const variables: Record<string, unknown> = { lang: language };
  keys.forEach((id, i) => (variables[`p${i}`] = id));
  const defs = keys.map((_, i) => `$p${i}: String!`).join(", ");
  const parts = keys.map((_, i) => `i${i}: item(path: $p${i}, language: $lang) { ${EDGE_SHAPES[shape]} }`);
  try {
    const data = await query<Record<string, EdgeItem | null>>(
      `query Items($lang: String!, ${defs}) { ${parts.join(" ")} }`,
      variables,
    );
    return new Map(keys.map((id, i) => [id, data[`i${i}`] ?? null]));
  } catch (e) {
    if (e instanceof GraphQLError && /complex|nested|depth/i.test(e.message) && keys.length > 1) {
      // Too complex: the same data for fewer items.
      const half = Math.ceil(keys.length / 2);
      const answers = await Promise.all([
        readEdge(query, keys.slice(0, half), language, shape),
        readEdge(query, keys.slice(half), language, shape),
      ]);
      return new Map(answers.flatMap((a) => [...a]));
    }
    if (e instanceof GraphQLError && shape + 1 < EDGE_SHAPES.length) return readEdge(query, keys, language, shape + 1);
    return new Map(keys.map((key) => [key, e as Error]));
  }
}

export interface Reads {
  authoring(language: string, body: string): Loader<RawItem>;
  /** With field values. */
  edge(side: "preview" | "live", language: string): Loader<EdgeItem>;
  /** Only whether the item is live. */
  onLive(language: string): Loader<EdgeItem>;
}

export function createReads(api: Api, windowMs?: number): Reads {
  const loaders = new Map<string, Loader<never>>();
  const loader = <T>(key: string, read: (keys: string[]) => Promise<Answers<T>>, size?: number): Loader<T> => {
    const known = loaders.get(key) as Loader<T> | undefined;
    if (known) return known;
    const made = new Loader<T>(read, windowMs, size);
    loaders.set(key, made as unknown as Loader<never>);
    return made;
  };
  return {
    authoring: (language, body) => loader(`authoring|${language}|${body}`, (keys) => readAuthoring(api, keys, language, body)),
    edge: (side, language) => loader(`${side}|${language}`, (keys) => readEdge(api[side], keys, language, 0), EDGE_BATCH),
    onLive: (language) => loader(`onLive|${language}`, (keys) => readEdge(api.live, keys, language, EDGE_SHAPES.length - 1)),
  };
}
