import assert from "node:assert/strict";
import test from "node:test";
import type { ItemResult, PageResult } from "./check-page.ts";
import { type ComponentChanges, NO_CHANGES } from "./components.ts";
import { locationText, pageState } from "./page-state.ts";
import { type Status, worst } from "./verdict.ts";

type Part = { status: Status; onLive?: boolean; draftState?: string };
function state(page: Part, content: Part[] = [], components: ComponentChanges = NO_CHANGES, status?: Status) {
  const item = (p: Part, n: number): ItemResult => ({
    id: String(n), name: "x", path: "", isPage: n === 0, reason: "", next: "", components: [], uses: [], differences: [],
    formattingOnly: false, ...p,
  });
  const items = [page, ...content].map(item);
  const r: PageResult = {
    page: { id: "0", name: "Home", siteName: "s", homeId: "h", path: "/p" }, language: "en", checkedAt: "",
    status: status ?? worst(items.map((i) => i.status)), items, components, notes: [],
  };
  return pageState(r);
}
const LIVE: Part = { status: "live", onLive: true };

test("everything live is published", () => assert.equal(state(LIVE, [LIVE]).label, "Published"));
test("missing content makes a live page partly published", () => {
  const s = state(LIVE, [{ status: "not-published", onLive: false }, { status: "not-published", onLive: false }]);
  assert.equal(`${s.label} · ${s.detail}`, "Partly published · 2 to publish");
});
test("content that is a draft and not live also makes it partly published", () =>
  assert.equal(state(LIVE, [{ status: "waiting", onLive: false, draftState: "Draft" }]).id, "partly"));
test("a component that isn't live yet makes it partly published", () => {
  const added = [{ uid: "u", name: "Hero", placeholder: "m", placeholderKey: "m", dataSource: "", params: {} }];
  assert.equal(state({ status: "changed", onLive: true }, [], { ...NO_CHANGES, added }).id, "partly");
});
test("older content on live is unpublished changes", () =>
  assert.equal(state(LIVE, [{ status: "changed", onLive: true }]).id, "changes"));
test("a page that never went live is a draft, held back or not published", () => {
  assert.equal(state({ status: "waiting", onLive: false, draftState: "Draft" }).id, "draft");
  assert.equal(state({ status: "waiting", onLive: false }).id, "held");
  assert.equal(state({ status: "not-published", onLive: false }).id, "not-published");
});
test("a live page with a newer draft is not called a draft", () =>
  assert.equal(state({ status: "waiting", onLive: true, draftState: "Draft" }).label, "Published, newer draft"));
test("unread parts are never published", () => {
  assert.equal(state(LIVE, [{ status: "unknown" }]).id, "unknown");
  assert.equal(state({ status: "unknown" }).id, "unknown");
  assert.equal(state(LIVE, [], NO_CHANGES, "unknown").id, "unknown");
});
test("missing language and content that should be off", () => {
  assert.equal(state({ status: "no-version", onLive: false }).id, "no-version");
  assert.equal(state({ status: "should-not-be-live", onLive: true }).id, "should-not-be-live");
});
test("locations start at the site", () => {
  assert.equal(locationText("/sitecore/content/c/s/Data/A/B", "/sitecore/content/c/s"), "Data › A › B");
  assert.equal(locationText("/sitecore/content/c/site2/Data/A", "/sitecore/content/c/s"), "/sitecore/content/c/site2/Data/A");
  assert.equal(locationText("/x", undefined), "/x");
});
