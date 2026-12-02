import assert from "node:assert/strict";
import test from "node:test";
import type { Api } from "./api.ts";
import { type PageResult, checkPage } from "./check-page.ts";
import { pageState } from "./page-state.ts";

/**
 * Random sites and random publishing, against one rule: LiveCheck may say
 * "Published" only when visitors get exactly the latest page and its images.
 */
const hex = (n: number) => n.toString(16).padStart(32, "0");
const guid = (id: string) => `{${id.replace(/^(.{8})(.{4})(.{4})(.{4})/, "$1-$2-$3-$4-").toUpperCase()}}`;
const [PAGE, HOME] = [hex(1), hex(2)];
const ROOT = "/sitecore/content/c/site";

interface Item {
  title: string;
  picks: string[];
  image?: string;
}
type Store = Map<string, Item>;
type Shape = "plain" | "query" | "alias";
interface Comp {
  uid: string;
  ds: string;
  shape: Shape;
}

function random(seed: number) {
  let s = seed;
  const next = () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
  return { next, int: (n: number) => Math.floor(next() * n), chance: (p: number) => next() < p };
}

/** What a component gets. `copies`: plain contents hold picked items as they were at publish time. */
function contents(c: Comp, shape: Shape, store: Store, media: Set<string>, copies: Store, host: string, preview: boolean): unknown {
  const ds = store.get(c.ds);
  const src = (id: string) => `https://${host}/${preview ? "-/media" : "t/media"}/i${parseInt(id, 16)}.jpg?h=1${preview ? "&ttc=9&hash=AB" : ""}`;
  void media;
  if (shape === "plain") {
    if (!ds) return {};
    return {
      Title: { value: ds.title },
      ...(ds.image ? { Image: { value: { src: src(ds.image) } } } : {}),
      Features: ds.picks.flatMap((p) => {
        const item = copies.get(p);
        return item ? [{ id: guid(p), name: p, fields: { Title: { value: item.title } } }] : [];
      }),
    };
  }
  if (!ds) return { data: { datasource: null } };
  const list = ds.picks.flatMap((p) => {
    const item = store.get(p);
    return item ? [{ id: p.toUpperCase(), title: { jsonValue: { value: item.title } } }] : [];
  });
  const image = ds.image ? { image: { jsonValue: { value: { src: src(ds.image) } } } } : {};
  return shape === "query"
    ? { data: { datasource: { title: { jsonValue: { value: ds.title } }, ...image, features: { targetItems: list } } } }
    : { data: { datasource: { heading: { jsonValue: { value: ds.title } }, ...image, stuff: { things: list } } } };
}

function scenario(seed: number) {
  const r = random(seed);
  const picks = [10, 11, 12, 13, 14].map(hex);
  const images = [20, 21].map(hex);
  const sources = [30, 31].map(hex);
  const latest: Store = new Map();
  for (const p of picks) latest.set(p, { title: `pick ${p.slice(-2)}`, picks: [] });
  for (const d of sources) {
    latest.set(d, {
      title: `ds ${d.slice(-2)}`,
      picks: picks.filter(() => r.chance(0.5)),
      image: r.chance(0.6) ? images[r.int(2)] : undefined,
    });
  }
  const shapes: Shape[] = ["plain", "query", "alias"];
  const comps = sources.map((ds, i): Comp => ({ uid: hex(40 + i), ds, shape: shapes[r.int(3)] as Shape }));

  // Live: some items missing, some older, copies made at another time, perhaps an unpublished rendering.
  const quiet = r.chance(0.3);
  const live: Store = new Map();
  for (const [id, item] of latest) {
    if (!quiet && r.chance(0.15)) continue;
    live.set(id, !quiet && r.chance(0.15) ? { ...item, title: `${item.title} old`, picks: r.chance(0.3) ? item.picks.slice(1) : item.picks } : item);
  }
  const copies: Store = new Map();
  for (const p of picks) {
    const item = latest.get(p) as Item;
    if (!quiet && r.chance(0.1)) continue;
    copies.set(p, !quiet && r.chance(0.15) ? { ...item, title: `${item.title} older` } : item);
  }
  const liveMedia = new Set(images.filter(() => quiet || r.chance(0.7)));
  const liveShapes = comps.map((c) => (!quiet && r.chance(0.1) ? (shapes[r.int(3)] as Shape) : c.shape));
  return { latest, live, copies, comps, liveMedia, liveShapes };
}

function run(s: ReturnType<typeof scenario>): Promise<PageResult> {
  const layout = (isLive: boolean) => {
    const main = s.comps.map((c, i) => ({
      uid: c.uid,
      componentName: `Comp${i}`,
      dataSource: c.ds,
      params: {},
      fields: isLive
        ? contents(c, s.liveShapes[i] as Shape, s.live, s.liveMedia, s.copies, "edge.sitecorecloud.io", false)
        : contents(c, c.shape, s.latest, new Set(), s.latest, "xmc-a.sitecorecloud.io", true),
    }));
    return { layout: { item: { rendered: { sitecore: { route: { itemId: PAGE, placeholders: { main } } } } } } };
  };
  const edge = (isLive: boolean) => async (query: string, vars: Record<string, unknown>) => {
    if (query.includes("layout(")) return layout(isLive);
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(vars)) {
      if (!/^p[0-9]/.test(k)) continue;
      const id = String(v);
      const item = (isLive ? s.live : s.latest).get(id);
      const isMedia = /^0*1[45]$/.test(id);
      const there = id === PAGE || (isMedia ? !isLive || s.liveMedia.has(id) : Boolean(item));
      const fields = item
        ? [
            { name: "Title", value: item.title },
            { name: "Features", value: item.picks.map(guid).join("|") },
            { name: "Image", value: item.image ? `<image mediaid="${guid(item.image)}" />` : "" },
          ]
        : [{ name: "Title", value: "page" }];
      out[`i${k.slice(1)}`] = there ? { id, fields, updated: { value: "x" } } : null;
    }
    return out;
  };
  const authoring = async (_: string, vars: Record<string, unknown>) => {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(vars)) {
      if (!/^k[0-9]/.test(k)) continue;
      if (vars[`n${k.slice(1)}`] !== undefined) out[k] = null;
      else {
        const path = v === HOME ? `${ROOT}/Home` : v === PAGE ? `${ROOT}/Home/p` : `${ROOT}/Data/${String(v)}`;
        out[k] = { itemId: v, name: path.split("/").pop(), path, fields: {} };
      }
    }
    return out;
  };
  const api = { preview: edge(false), live: edge(true), authoring } as unknown as Api;
  return checkPage(api, { id: PAGE, name: "p", siteName: "s", homeId: HOME }, "en");
}

/** The truth, worked out without LiveCheck: do visitors get the latest page? */
function visitorsGetTheLatest(s: ReturnType<typeof scenario>): boolean {
  return s.comps.every((c, i) => {
    const same =
      JSON.stringify(contents(c, c.shape, s.latest, new Set(), s.latest, "h", false)) ===
      JSON.stringify(contents(c, s.liveShapes[i] as Shape, s.live, s.liveMedia, s.copies, "h", false));
    const image = s.latest.get(c.ds)?.image;
    return same && (!image || s.liveMedia.has(image));
  });
}

/** Runs all seeds at once in groups, as every run waits for its batching windows. */
async function forSeeds(count: number, each: (seed: number) => Promise<void>) {
  for (let from = 1; from <= count; from += 250) {
    await Promise.all(Array.from({ length: Math.min(250, count - from + 1) }, (_, i) => each(from + i)));
  }
}

test("never 'Published' unless visitors get the latest page (3000 random sites)", async () => {
  let good = 0;
  let bad = 0;
  await forSeeds(3000, async (seed) => {
    const s = scenario(seed);
    const result = await run(s);
    const state = pageState(result);
    if (visitorsGetTheLatest(s)) good++;
    else {
      bad++;
      assert.notEqual(state.id, "published", `seed ${seed}: published, but visitors get something else`);
      assert.notEqual(result.status, "live", `seed ${seed}`);
    }
  });
  console.log(`random sites: ${good} up to date, ${bad} not`);
  assert.ok(good > 300 && bad > 300);
});

test("no false alarm on a fully published page (500 random sites)", async () => {
  await forSeeds(500, async (seed) => {
    const s = scenario(seed);
    const published = {
      ...s,
      live: s.latest,
      copies: s.latest,
      liveMedia: new Set([20, 21].map(hex)),
      liveShapes: s.comps.map((c) => c.shape),
    };
    const result = await run(published);
    assert.equal(pageState(result).id, "published", `seed ${seed}: ${result.notes.join()} ${result.items.map((i) => i.status).join()}`);
  });
});

test("every problem has a next step or a note (1000 random sites)", async () => {
  await forSeeds(1000, async (seed) => {
    const s = scenario(seed);
    if (visitorsGetTheLatest(s)) return;
    const r = await run(s);
    assert.ok(r.notes.length > 0 || r.items.some((i) => i.status !== "live" && i.next), `seed ${seed}`);
  });
});

test("a component that differs while every item looks fine is never called live", async () => {
  // Only the rendering changed: the same items, delivered in another shape.
  const s = scenario(1);
  const same = { ...s, live: s.latest, copies: s.latest, liveMedia: new Set([20, 21].map(hex)) };
  const r = await run({
    ...same,
    comps: s.comps.map((c) => ({ ...c, shape: "query" as Shape })),
    liveShapes: s.comps.map(() => "plain" as Shape),
  });
  assert.equal(pageState(r).id, "unknown");
  assert.match(r.notes.join(), /no item explains it/);
});
