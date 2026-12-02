import assert from "node:assert/strict";
import test from "node:test";
import type { ItemResult, PageResult } from "./check-page.ts";
import { NO_CHANGES } from "./components.ts";
import { pageStatus, readableName, summarize } from "./summary.ts";
import { type Status, worst } from "./verdict.ts";

const result = (page: Status, ...content: Status[]): PageResult => {
  const item = (status: Status, isPage: boolean, n: number): ItemResult => ({
    status, isPage, id: String(n), name: "x", path: "", reason: "", next: "", components: [], uses: [], differences: [], formattingOnly: false,
  });
  const items = [item(page, true, 0), ...content.map((s, i) => item(s, false, i + 1))];
  return {
    page: { id: "0", name: "Home", siteName: "s", homeId: "h", path: "/p" },
    language: "en", checkedAt: "", status: page === "no-version" ? page : worst(items.map((i) => i.status)),
    items, components: NO_CHANGES, notes: [],
  };
};
const text = (r: PageResult) => [summarize(r).headline, ...summarize(r).lines.map((l) => `${l.label}: ${l.text}`)].join(" | ");

test("page needs publishing, content is live", () =>
  assert.equal(text(result("changed", "live")), "1 thing to publish | Page: needs publishing | Content on the page: up to date"));
test("content needs publishing, page is live", () =>
  assert.equal(
    text(result("live", "changed", "not-published", "live", "waiting")),
    "2 things to publish | Page: up to date | Content on the page: 2 items need publishing, 1 waiting",
  ));
test("everything is live", () =>
  assert.equal(text(result("live", "live", "live")), "Everything is live | Page: up to date | Content on the page: all 2 items up to date"));
test("only waiting", () => assert.match(text(result("live", "waiting")), /^1 thing waiting, nothing to publish yet/));
test("missing language", () => assert.equal(text(result("no-version", "live")), "This page doesn't exist in en"));
test("unknown never reads as live", () => assert.match(text(result("unknown", "live")), /^This page couldn't be fully checked/));
test("component names", () => assert.equal(readableName("ContentBlock"), "Content Block"));
test("a live page with unpublished content needs publishing, it isn't 'not live'", () => {
  assert.equal(pageStatus(result("live", "not-published")), "changed");
  assert.equal(pageStatus(result("not-published", "live")), "not-published");
  assert.equal(pageStatus(result("live", "waiting")), "waiting");
});
