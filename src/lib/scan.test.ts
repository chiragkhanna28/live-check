import assert from "node:assert/strict";
import test from "node:test";
import { type Api, GraphQLError, createLimiter } from "./api.ts";
import { type PageResult, checkPage } from "./check-page.ts";
import { pageState } from "./page-state.ts";
import { quickStates } from "./quick-state.ts";
import { Loader, createReads } from "./reads.ts";
import { ResultStore } from "./result-store.ts";
import { type ScanJob, runScan } from "./scan.ts";

const hex = (n: number) => n.toString(16).padStart(32, "0");
const HOME = hex(1);
const SHARED = [hex(2), hex(3), hex(4)];
const PAGES = Array.from({ length: 1000 }, (_, i) => hex(1000 + i));
const ROOT = "/sitecore/content/c/site";
const nameOf = (id: string) => `p${parseInt(id, 16)}`;
const pathOf = (id: string) => (id === HOME ? `${ROOT}/Home` : SHARED.includes(id) ? `${ROOT}/Data/${nameOf(id)}` : `${ROOT}/Home/${nameOf(id)}`);

/** A site where every page shows the same three datasources. Counts requests. */
function site(options: { notLive?: Set<string>; bad?: string } = {}) {
  const count = { authoring: 0, preview: 0, live: 0 };
  const edge = (side: "preview" | "live") => async (query: string, vars: Record<string, unknown>) => {
    count[side]++;
    if (query.includes("layout(")) {
      const id = hex(Number(/\/p(\d+)$/.exec(String(vars.routePath))?.[1]));
      const main = SHARED.map((ds, i) => ({ uid: hex(50 + i), componentName: "Hero", dataSource: ds, params: {}, fields: {} }));
      return { layout: { item: { rendered: { sitecore: { route: { itemId: id, placeholders: { main } } } } } } };
    }
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(vars)) {
      if (!k.startsWith("p")) continue;
      const missing = side === "live" && options.notLive?.has(String(v));
      out[`i${k.slice(1)}`] = missing ? null : { id: v, fields: [{ name: "Title", value: "same" }], updated: { value: "x" } };
    }
    return out;
  };
  const api = {
    preview: edge("preview"),
    live: edge("live"),
    authoring: async (_: string, vars: Record<string, unknown>) => {
      count.authoring++;
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(vars)) {
        if (!k.startsWith("k")) continue;
        if (v === options.bad) throw new GraphQLError("no access");
        const path = String(v).startsWith("/") ? String(v) : pathOf(String(v));
        out[k] = { itemId: v, name: path.split("/").pop(), path, fields: {} };
      }
      return out;
    },
  } as unknown as Api;
  return { api, count, total: () => count.authoring + count.preview + count.live };
}
const ref = (id: string) => ({ id, name: nameOf(id), siteName: "site", homeId: HOME });
async function* jobs(ids: string[]): AsyncGenerator<ScanJob> {
  for (const id of ids) yield { page: ref(id), language: "en" };
}
const quiet = { result: () => {}, failure: () => {}, progress: () => {} };

test("1000 pages are checked with less than half of the requests, and the same results", async () => {
  const alone = site();
  for (const id of PAGES.slice(0, 20)) await checkPage(alone.api, ref(id), "en");
  const perPageAlone = alone.total() / 20;

  const together = site();
  const reads = createReads(together.api);
  const results: PageResult[] = [];
  await runScan(
    jobs(PAGES),
    (j) => checkPage(together.api, j.page, j.language, new Date(), reads),
    { ...quiet, result: (r) => results.push(r) },
    new AbortController().signal,
  );
  const perPage = together.total() / PAGES.length;
  console.log(`requests per page: alone ${perPageAlone}, in a scan ${perPage.toFixed(2)}`);
  assert.equal(results.length, 1000);
  assert.ok(results.every((r) => r.status === "live" && r.items.length === 4));
  assert.ok(perPage < perPageAlone / 2, `${perPage} of ${perPageAlone}`);
});

test("a shared item that is not live is found on every page that uses it", async () => {
  const s = site({ notLive: new Set([SHARED[0] as string]) });
  const reads = createReads(s.api);
  const results = await Promise.all(PAGES.slice(0, 30).map((id) => checkPage(s.api, ref(id), "en", new Date(), reads)));
  assert.ok(results.every((r) => pageState(r).id === "partly"));
});

test("an item that can't be read doesn't spoil the pages it was batched with", async () => {
  const s = site({ bad: PAGES[3] });
  const reads = createReads(s.api);
  const settled = await Promise.allSettled(PAGES.slice(0, 8).map((id) => checkPage(s.api, ref(id), "en", new Date(), reads)));
  assert.deepEqual(settled.map((r) => r.status === "fulfilled" && r.value.status), [...Array(3).fill("live"), false, ...Array(4).fill("live")]);
});

test("the quick status of 100 pages is cheap and never claims more than it read", async () => {
  const s = site({ notLive: new Set([PAGES[1] as string]) });
  const states = await quickStates(createReads(s.api), PAGES.slice(0, 100), "en");
  assert.equal(states.get(PAGES[0] as string)?.id, "page-live");
  assert.equal(states.get(PAGES[1] as string)?.id, "not-published");
  assert.ok(s.total() <= 25, `${s.total()} requests`);
});

test("a failed read is reported and can be tried again", async () => {
  let fail = true;
  const loader = new Loader<string>(async (keys) => {
    if (fail) throw new Error("down");
    return new Map(keys.map((k) => [k, k]));
  });
  const errors: string[] = [];
  assert.equal((await loader.many(["a", "b"], (e) => errors.push(e.message))).size, 0);
  assert.deepEqual(errors, ["down"]);
  fail = false;
  assert.equal((await loader.many(["a"], () => {})).get("a"), "a");
});

test("a scan stops, and drops what arrives afterwards", async () => {
  const controller = new AbortController();
  const seen: string[] = [];
  await runScan(
    jobs(PAGES),
    async (j) => {
      await new Promise((r) => setTimeout(r, 1));
      if (seen.length === 5) controller.abort();
      return { page: j.page } as PageResult;
    },
    { ...quiet, result: (r) => seen.push(r.page.id) },
    controller.signal,
  );
  assert.ok(seen.length <= 30, String(seen.length));
});

test("stopping doesn't wait for a slow page", async () => {
  const controller = new AbortController();
  setTimeout(() => controller.abort(), 10);
  const t = Date.now();
  await runScan(jobs(PAGES.slice(0, 3)), () => new Promise(() => {}), quiet, controller.signal);
  assert.ok(Date.now() - t < 500);
});

test("one failing page doesn't stop a scan", async () => {
  const failed: string[] = [];
  let last = { done: 0, found: 0, listed: false };
  await runScan(
    jobs(PAGES.slice(0, 20)),
    async (j) => {
      if (j.page.id === PAGES[4]) throw new Error("boom");
      return {} as PageResult;
    },
    { ...quiet, failure: (j) => failed.push(j.page.id), progress: (p) => (last = p) },
    new AbortController().signal,
  );
  assert.deepEqual(failed, [PAGES[4]]);
  assert.deepEqual(last, { done: 20, found: 20, listed: true });
});

test("many results cause few redraws, and a failure replaces an older result", async () => {
  const store = new ResultStore();
  let redraws = 0;
  store.subscribe(() => redraws++);
  const result = (id: string) =>
    ({ page: ref(id), language: "en", status: "live", items: [], components: { added: [] }, notes: [] }) as unknown as PageResult;
  for (const id of PAGES) store.setResult(result(id));
  await new Promise((r) => setTimeout(r, 350));
  assert.equal(redraws, 1);
  assert.equal(store.snapshot().results.length, 1000);
  store.setFailure(PAGES[0] as string, "p", "en", "boom", true);
  assert.equal(store.snapshot().results.length, 999);
  assert.equal(store.snapshot().failures.length, 1);
  assert.equal(store.get(PAGES[0] as string, "en")?.result, undefined);
});

test("a page the user opened goes before the waiting pages of a scan", async () => {
  const limit = createLimiter(1, 0);
  const order: string[] = [];
  const task = (name: string) => async () => {
    await new Promise((r) => setTimeout(r, 2));
    order.push(name);
  };
  await Promise.all([limit(task("scan 1")), limit(task("scan 2")), limit(task("scan 3")), limit(task("opened"), true)]);
  assert.deepEqual(order, ["scan 1", "opened", "scan 2", "scan 3"]);
});

test("batches stay within Edge's nesting limit, and a rejected one is split, not simplified", async () => {
  const s = site();
  const sizes: number[] = [];
  const strict = (limit: number) => ({
    ...s.api,
    live: async (query: string, vars: Record<string, unknown>) => {
      const n = Object.keys(vars).filter((k) => /^p\d/.test(k)).length;
      sizes.push(n);
      if (n * 3 > limit) throw new GraphQLError("Query is too nested to execute. Depth is 30 levels, maximum allowed on this endpoint is 15.");
      return s.api.live(query, vars);
    },
  }) as Api;
  const many = await createReads(strict(15)).edge("live", "en").many(PAGES.slice(0, 20), assert.fail);
  assert.deepEqual(sizes, [5, 5, 5, 5]);
  assert.ok([...many.values()].every((i) => i?.fields?.length === 1));
  const tight = await createReads(strict(6)).edge("live", "en").many(PAGES.slice(0, 5), assert.fail);
  assert.ok([...tight.values()].every((i) => i?.fields?.length === 1));
});

test("an item is judged on its own: whether its folder is live doesn't matter", async () => {
  const s = site({ notLive: new Set([SHARED[0] as string, `${ROOT}/Data`]) });
  const r = await checkPage(s.api, ref(PAGES[0] as string), "en");
  const status = (id: string | undefined) => r.items.find((i) => i.id === id);
  assert.equal(status(SHARED[0])?.next, "Publish this item in en.");
  assert.equal(status(SHARED[1])?.status, "live");
});

/** One page: a datasource with an image, and a picked item copied into the layout. */
function picked(o: { liveCopy?: string | null; latestCopy?: string | null; itemLive?: boolean; imageLive?: boolean; dsLive?: boolean }) {
  const [DS, PICK, IMG] = [hex(2), hex(3), hex(4)];
  const s = site();
  const layout = (copy: string | null | undefined) => {
    const Features = copy === null ? [] : [{ id: PICK, fields: { Title: { value: copy ?? "a" } } }];
    const main = [{ uid: hex(50), componentName: "Hero", dataSource: DS, params: {}, fields: { Features } }];
    return { layout: { item: { rendered: { sitecore: { route: { itemId: PAGES[0], placeholders: { main } } } } } } };
  };
  const edge = (live: boolean) => async (query: string, vars: Record<string, unknown>) => {
    if (query.includes("layout(")) return layout(live ? o.liveCopy : o.latestCopy);
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(vars)) {
      if (!/^p\d/.test(k)) continue;
      const missing = live && ((v === PICK && !o.itemLive) || (v === IMG && !o.imageLive) || (v === DS && o.dsLive === false));
      const image = v === DS ? [{ name: "Image", value: `<image mediaid="{${IMG.replace(/^(.{8})(.{4})(.{4})(.{4})/, "$1-$2-$3-$4-").toUpperCase()}}" />` }] : [];
      out[`i${k.slice(1)}`] = missing ? null : { id: v, fields: [{ name: "Title", value: "same" }, ...image], updated: { value: "x" } };
    }
    return out;
  };
  const api = { ...s.api, preview: edge(false), live: edge(true) } as unknown as Api;
  return checkPage(api, ref(PAGES[0] as string), "en").then((r) => ({ r, pick: r.items.find((i) => i.id === PICK), img: r.items.find((i) => i.id === IMG) }));
}

test("a picked item that was never published is live when the live page delivers it", async () => {
  const { r, pick, img } = await picked({ imageLive: true });
  assert.equal(pick?.status, "live");
  assert.equal(img?.status, "live");
  assert.equal(r.status, "live");
  assert.equal(pageState(r).id, "published");
});

test("a picked item is out of date when the live page delivers an older copy, even if the item is published", async () => {
  const { pick } = await picked({ imageLive: true, itemLive: true, liveCopy: "old", latestCopy: "new" });
  assert.equal(pick?.status, "changed");
  assert.match(pick?.reason ?? "", /older version/);
});

test("a picked item that the live page doesn't deliver keeps its own status", async () => {
  assert.equal((await picked({ imageLive: true, liveCopy: null })).pick?.status, "not-published");
  const removed = (await picked({ imageLive: true, latestCopy: null })).pick;
  assert.match(removed?.reason ?? "", /no longer picked/);
});

test("an image that isn't live is found, with its field", async () => {
  const { r, img } = await picked({});
  assert.equal(img?.status, "not-published");
  assert.deepEqual(img?.uses.map((u) => [u.component, u.field]), [["Hero", "Image"]]);
  assert.equal(pageState(r).id, "partly");
});

/** One page whose component reads a picked item with a GraphQL query. */
function queriedPage(o: { latest?: string; live?: string | null; itemLive?: boolean; withId?: boolean; liveOld?: boolean }) {
  const [DS, PICK] = [hex(2), hex(3)];
  const s = site();
  const layout = (title: string | null, old = false) => {
    const node = { ...(o.withId === false ? {} : { id: PICK.toUpperCase() }), name: "p", title: { jsonValue: { value: title } } };
    const query = { data: { datasource: { title: { jsonValue: { value: "t" } }, features: { targetItems: title === null ? [] : [node] }, category: { targetItem: null } } } };
    const plain = { Features: [{ id: PICK, fields: { Title: { value: title } } }] };
    const main = [{ uid: hex(50), componentName: "Hero", dataSource: DS, params: {}, fields: old ? plain : query }];
    return { layout: { item: { rendered: { sitecore: { route: { itemId: PAGES[0], placeholders: { main } } } } } } };
  };
  const latest = o.latest ?? "a";
  const live = o.live === undefined ? "a" : o.live;
  const edge = (isLive: boolean) => async (query: string, vars: Record<string, unknown>) => {
    if (query.includes("layout(")) return isLive ? layout(live, o.liveOld) : layout(latest);
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(vars)) {
      if (!k.startsWith("p")) continue;
      const gone = isLive && v === PICK && o.itemLive === false;
      out[`i${k.slice(1)}`] = gone ? null : { id: v, fields: [{ name: "Title", value: v === PICK ? (isLive ? live : latest) : "same" }], updated: { value: "x" } };
    }
    return out;
  };
  const api = { ...s.api, preview: edge(false), live: edge(true) } as unknown as Api;
  return checkPage(api, ref(PAGES[0] as string), "en").then((r) => ({ r, pick: r.items.find((i) => i.id === PICK) }));
}

test("an item read by a GraphQL query is found, with its field", async () => {
  const { r, pick } = await queriedPage({});
  assert.equal(pick?.status, "live");
  assert.deepEqual(pick?.uses.map((u) => [u.component, u.field]), [["Hero", "features"]]);
  assert.equal(r.status, "live");
});

test("a changed item read by a query needs only its own publish, and shows what changed", async () => {
  const { r, pick } = await queriedPage({ latest: "new", live: "old" });
  assert.equal(pick?.status, "changed");
  assert.deepEqual(pick?.differences, [{ field: "Title", latest: "new", live: "old" }]);
  assert.equal(pick?.next, "Publish this item in en.");
  assert.equal(pageState(r).id, "changes");
});

test("an unpublished item read by a query is missing for visitors", async () => {
  const { r, pick } = await queriedPage({ live: null, itemLive: false });
  assert.equal(pick?.status, "not-published");
  assert.equal(pageState(r).id, "partly");
});

test("queried items without an ID are never silently passed as live", async () => {
  const { r } = await queriedPage({ withId: false });
  assert.equal(r.status, "unknown");
  assert.match(r.notes.join(), /Hero › features.*doesn't return their IDs/);
});

test("while only the latest page uses the query, the item's own status counts", async () => {
  const { pick } = await queriedPage({ latest: "new", live: "old", liveOld: true });
  assert.equal(pick?.status, "changed");
  assert.equal(pick?.next, "Publish this item in en.");
});
