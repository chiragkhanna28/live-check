import assert from "node:assert/strict";
import test from "node:test";
import { type Api, GraphQLError, createLimiter } from "./api.ts";
import { checkPage } from "./check-page.ts";
import { csvReport, rootCauses, textReport } from "./report.ts";

const PAGE = "11111111111111111111111111111111";
const HOME = "22222222222222222222222222222222";
const DS = "33333333333333333333333333333333";
const DRAFT = "44444444444444444444444444444444";
const UID = "55555555555555555555555555555555";
const UID2 = "66666666666666666666666666666666";
const now = new Date("2026-12-02T12:00:00Z");

interface World {
  /** "id|language" → field values; absent = not there. */
  preview: Record<string, Record<string, string> | null>;
  live: Record<string, Record<string, string> | null>;
  /** "id|language", id or path → item. */
  authoring: Record<string, Record<string, unknown>>;
  paramsPreview?: Record<string, string>;
  /** "id|language|field" → value stored in authoring. */
  stored?: Record<string, string>;
  /** Presentation details of the page item. */
  pageLayout?: string;
  uidsPreview?: string[];
  uidsLive?: string[] | null;
  liveError?: Error;
  rejectFields?: boolean;
}

const layout = (uids: string[], params: Record<string, string> = { FieldNames: "Default" }) => ({
  layout: {
    item: {
      rendered: {
        sitecore: {
          route: {
            itemId: PAGE,
            placeholders: { main: uids.map((uid) => ({ uid, componentName: "Hero", dataSource: `{${DS}}`, params, fields: {} })) },
          },
        },
      },
    },
  },
});

function fake(w: World): Api {
  const edge = (side: "preview" | "live") => async (query: string, vars: Record<string, unknown>) => {
    if (side === "live" && w.liveError) throw w.liveError;
    if (query.includes("layout(")) {
      const uids = side === "preview" ? (w.uidsPreview ?? [UID]) : w.uidsLive === undefined ? [UID] : w.uidsLive;
      return uids ? layout(uids, side === "preview" ? w.paramsPreview : undefined) : { layout: { item: null } };
    }
    if (w.rejectFields && query.includes("fields(")) throw new GraphQLError("Cannot query field");
    const out: Record<string, unknown> = {};
    for (const [k, id] of Object.entries(vars)) {
      if (!k.startsWith("p")) continue;
      const item = w[side][`${id}|${vars.lang}`] ?? null;
      const fields = query.includes("fields(") && item ? Object.entries(item).map(([name, value]) => ({ name, value })) : undefined;
      out[`i${k.slice(1)}`] = item && { id, fields, updated: { value: item.__Updated ?? null } };
    }
    return out;
  };
  return {
    preview: edge("preview"),
    live: edge("live"),
    authoring: async (query: string, vars: Record<string, unknown>) => {
      if (query.includes("PageLayoutFields")) {
        if (w.pageLayout === undefined) throw new Error("no access");
        return { item: { shared: { value: "" }, final: { value: w.pageLayout } } };
      }
      const out: Record<string, unknown> = {};
      for (const [k, key] of Object.entries(vars)) {
        if (!k.startsWith("k")) continue;
        const field = vars[`n${k.slice(1)}`];
        if (field !== undefined) {
          const value = w.stored?.[`${key}|${vars.lang}|${field}`];
          out[k] = { stored: value === undefined ? null : { value } };
        } else out[k] = w.authoring[`${key}|${vars.lang}`] ?? w.authoring[String(key)] ?? null;
      }
      return out;
    },
  } as unknown as Api;
}

const ref = { id: `{${PAGE}}`, name: "Sale", siteName: "site", homeId: HOME };
const PAGE_PATH = "/sitecore/content/c/site/Home/Sale";
const DS_PATH = "/sitecore/content/c/site/Data/Hero";
const item = (id: string, path: string, extra = {}) => ({ itemId: id, name: path.split("/").pop(), path, fields: {}, ...extra });
const world = (): World => ({
  authoring: {
    [HOME]: item(HOME, "/sitecore/content/c/site/Home"),
    [PAGE]: item(PAGE, PAGE_PATH),
    [DS]: item(DS, DS_PATH),
    [DRAFT]: item(DRAFT, "/sitecore/system/Workflows/w/Draft", { final: { value: "" } }),
  },
  preview: { [`${PAGE}|en`]: { Title: "a" }, [`${DS}|en`]: { Text: "new" } },
  live: { [`${PAGE}|en`]: { Title: "a" }, [`${DS}|en`]: { Text: "new" } },
});

test("a fully published page is live", async () => {
  assert.equal((await checkPage(fake(world()), ref, "en", now)).status, "live");
});

test("a changed datasource is found with its field and component", async () => {
  const w = world();
  w.live[`${DS}|en`] = { Text: "old" };
  const r = await checkPage(fake(w), ref, "en", now);
  const ds = r.items.find((i) => i.id === DS);
  assert.equal(r.status, "changed");
  assert.deepEqual(ds?.differences, [{ field: "Text", latest: "new", live: "old" }]);
  assert.deepEqual(ds?.components, ["Hero"]);
  assert.match(textReport(r), /Publish this item in en/);
});

test("each language is checked on its own", async () => {
  const w = world();
  w.authoring[`${PAGE}|fr`] = item(PAGE, PAGE_PATH, { fields: null });
  assert.equal((await checkPage(fake(w), ref, "en", now)).status, "live");
  assert.equal((await checkPage(fake(w), ref, "fr", now)).status, "no-version");
  // French exists in authoring but was never published.
  w.authoring[`${PAGE}|fr`] = item(PAGE, PAGE_PATH);
  assert.equal((await checkPage(fake(w), ref, "fr", now)).status, "not-published");
});

test("a datasource missing one language is listed, without failing the page", async () => {
  const w = world();
  w.authoring[`${DS}|fr`] = item(DS, DS_PATH, { fields: null });
  w.preview[`${PAGE}|fr`] = { Title: "b" };
  w.live[`${PAGE}|fr`] = { Title: "b" };
  const r = await checkPage(fake(w), ref, "fr", now);
  assert.equal(r.status, "live");
  assert.equal(r.items.find((i) => i.id === DS)?.status, "no-version");
});

test("a draft datasource waits and names the workflow state", async () => {
  const w = world();
  w.live[`${DS}|en`] = { Text: "old" };
  w.authoring[DS] = item(DS, DS_PATH, { state: { value: `{${DRAFT}}` } });
  const r = await checkPage(fake(w), ref, "en", now);
  assert.equal(r.status, "waiting");
  assert.match(r.items.find((i) => i.id === DS)?.reason ?? "", /Draft/);
});

test("a restricted parent folder is the reason", async () => {
  const w = world();
  w.live[`${DS}|en`] = null;
  const folder = "/sitecore/content/c/site/Data";
  w.authoring[folder] = item("x", folder, { never: { value: "1" } });
  const ds = (await checkPage(fake(w), ref, "en", now)).items.find((i) => i.id === DS);
  assert.equal(ds?.status, "waiting");
  assert.match(ds?.reason ?? "", /site\/Data/);
});

test("an Edge outage is unknown, never 'not published'", async () => {
  const w = world();
  w.liveError = new Error("503");
  const r = await checkPage(fake(w), ref, "en", now);
  assert.equal(r.status, "unknown");
  assert.ok(r.items.every((i) => i.status === "unknown"));
  assert.ok(r.notes.length > 0);
});

test("falls back to update time when Edge rejects the field query", async () => {
  const w = world();
  w.rejectFields = true;
  w.authoring[PAGE] = item(PAGE, PAGE_PATH, { updated: { value: "2" } });
  w.authoring[DS] = item(DS, DS_PATH, { updated: { value: "2" } });
  w.live = { [`${PAGE}|en`]: { __Updated: "2" }, [`${DS}|en`]: { __Updated: "1" } };
  const r = await checkPage(fake(w), ref, "en", now);
  assert.equal(r.items.find((i) => i.id === DS)?.status, "changed");
  assert.equal(r.items.find((i) => i.isPage)?.status, "live");
});

test("added and removed components are reported", async () => {
  const w = world();
  w.uidsPreview = [UID2];
  const r = await checkPage(fake(w), ref, "en", now);
  assert.equal(r.components.added.length, 1);
  assert.equal(r.components.removed.length, 1);
  assert.equal(r.status, "changed");
});

test("an item on Edge without a live route is not a clean result", async () => {
  const w = world();
  w.uidsLive = null;
  const r = await checkPage(fake(w), ref, "en", now);
  assert.equal(r.status, "unknown");
  assert.match(r.notes.join(), /no page at its route/);
});

test("a shared item is one root cause", async () => {
  const w = world();
  w.live[`${DS}|en`] = null;
  const r = await checkPage(fake(w), ref, "en", now);
  const causes = rootCauses([r, { ...r, page: { ...r.page, path: "/other" } }]);
  assert.equal(causes.length, 1);
  assert.equal(causes[0]?.pages.length, 2);
  assert.match(csvReport([r], [{ page: "/x", language: "en", error: "boom" }]), /Check failed/);
});

test("the limiter never exceeds its concurrency", async () => {
  const limit = createLimiter(2, 0);
  let active = 0;
  let peak = 0;
  await Promise.all(
    Array.from({ length: 10 }, () =>
      limit(async () => {
        peak = Math.max(peak, ++active);
        await new Promise((r) => setTimeout(r, 2));
        active--;
      }),
    ),
  );
  assert.equal(peak, 2);
});

test("a changed variant is reported, with both values", async () => {
  const w = world();
  w.paramsPreview = { FieldNames: "Wide" };
  const r = await checkPage(fake(w), ref, "en", now);
  assert.equal(r.status, "changed");
  assert.deepEqual(r.components.changed[0]?.differences, [{ field: "Variant", latest: "Wide", live: "Default" }]);
  assert.match(textReport(r), /Variant: live "Default", latest "Wide"/);
  assert.match(csvReport([r], []), /Component changed/);
});

test("a variant change on a draft page waits", async () => {
  const w = world();
  w.paramsPreview = { FieldNames: "Wide" };
  w.authoring[PAGE] = item(PAGE, PAGE_PATH, { state: { value: DRAFT } });
  const r = await checkPage(fake(w), ref, "en", now);
  assert.equal(r.status, "waiting");
  assert.match(r.componentsHeldBy ?? "", /Draft/);
});

test("an empty parameter equals a missing one", async () => {
  const w = world();
  w.paramsPreview = { FieldNames: "Default", Styles: "" };
  assert.equal((await checkPage(fake(w), ref, "en", now)).status, "live");
});

test("component order is compared", async () => {
  const w = world();
  w.uidsPreview = [UID, UID2];
  w.uidsLive = [UID2, UID];
  const r = await checkPage(fake(w), ref, "en", now);
  assert.deepEqual(r.components.reordered, ["main"]);
  assert.equal(r.status, "changed");
});

test("a value that authoring stores exactly as live is not a difference", async () => {
  const w = world();
  const wrapped = '<div class="ck-content"><p>new</p></div>';
  w.preview[`${DS}|en`] = { Text: wrapped };
  w.stored = { [`${DS}|en|Text`]: "new" };
  assert.equal((await checkPage(fake(w), ref, "en", now)).status, "live");
  // Authoring really stores the markup: an unpublished formatting change.
  w.stored = { [`${DS}|en|Text`]: wrapped };
  const r = await checkPage(fake(w), ref, "en", now);
  const ds = r.items.find((i) => i.id === DS);
  assert.equal(r.status, "changed");
  assert.equal(ds?.formattingOnly, true);
  assert.match(ds?.reason ?? "", /words are the same/);
});

test("a page with a variant change is not up to date, only its content is", async () => {
  const w = world();
  w.paramsPreview = { FieldNames: "Wide" };
  w.pageLayout = `<r uid="{${UID.toUpperCase()}}" />`;
  const r = await checkPage(fake(w), ref, "en", now);
  assert.deepEqual(
    r.items.map((i) => i.status),
    ["changed", "live"],
  );
  assert.equal(r.items[0]?.next, "Publish this page in en.");
  assert.match(r.items[0]?.reason ?? "", /component changes/);
});

test("a component from a design says to publish the design", async () => {
  const w = world();
  w.paramsPreview = { FieldNames: "Wide" };
  w.pageLayout = "<r />";
  assert.match((await checkPage(fake(w), ref, "en", now)).items[0]?.next ?? "", /^Publish the partial or page design/);
  // Presentation details can't be read: mention both.
  w.pageLayout = undefined;
  assert.match((await checkPage(fake(w), ref, "en", now)).items[0]?.next ?? "", /Publish this page.*design too/);
});
