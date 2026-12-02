import assert from "node:assert/strict";
import test from "node:test";
import { diffFields, normalizeValue } from "./compare.ts";
import { type AuthoringFacts, decide, parseSitecoreDate, worst } from "./verdict.ts";

const now = new Date("2026-12-02T12:00:00Z");
const base: AuthoringFacts = { name: "A", path: "/sitecore/content/a", hasVersion: true, workflow: null };
const run = (
  f: Partial<AuthoringFacts> | null | undefined,
  live: { exists: boolean; updated?: string } | undefined,
  diff?: number,
) =>
  decide({
    facts: f && { ...base, ...f },
    live,
    differences:
      diff === undefined ? undefined : Array.from({ length: diff }, (_, i) => ({ field: `f${i}`, latest: "x", live: "y" })),
    language: "fr-FR",
    now,
  }).status;

test("published and equal is live", () => assert.equal(run({}, { exists: true }, 0), "live"));
test("published but different is changed", () => assert.equal(run({}, { exists: true }, 2), "changed"));
test("publishable but absent is not published", () => assert.equal(run({}, { exists: false }), "not-published"));
test("a missing language version is its own status", () =>
  assert.equal(run({ hasVersion: false }, { exists: false }), "no-version"));
test("no version but served (fallback) is unknown", () =>
  assert.equal(run({ hasVersion: false }, { exists: true }), "unknown"));
test("a draft waits, unless live already matches", () => {
  const workflow = { state: "Draft", final: false };
  assert.equal(run({ workflow }, { exists: false }), "waiting");
  assert.equal(run({ workflow }, { exists: true }, 1), "waiting");
  assert.equal(run({ workflow }, { exists: true }, 0), "live");
});
test("a final workflow state does not wait", () =>
  assert.equal(run({ workflow: { state: "Approved", final: true } }, { exists: false }), "not-published"));
test("restricted but live should not be live", () => {
  assert.equal(run({ neverPublish: true }, { exists: true }, 0), "should-not-be-live");
  assert.equal(run({ publishTo: new Date("2026-01-01") }, { exists: true }, 0), "should-not-be-live");
  assert.equal(run({ blockedBy: { path: "/p", reason: "off" } }, { exists: true }, 0), "should-not-be-live");
});
test("a future schedule waits", () => {
  assert.equal(run({ publishFrom: new Date("2027-01-01") }, { exists: false }), "waiting");
  assert.equal(run({ validFrom: new Date("2027-01-01") }, { exists: true }, 1), "waiting");
});
test("an unreadable source is never reported as published or not", () => {
  assert.equal(run({}, undefined), "unknown");
  assert.equal(run(undefined, { exists: false }), "unknown");
  assert.equal(run(null, { exists: true }), "unknown");
});
test("falls back to update time without field values", () => {
  assert.equal(run({ updated: "1" }, { exists: true, updated: "1" }), "live");
  assert.equal(run({ updated: "2" }, { exists: true, updated: "1" }), "changed");
  assert.equal(run({}, { exists: true }), "unknown");
});
test("dates", () => {
  assert.equal(parseSitecoreDate("20260115T093000Z")?.toISOString(), "2026-01-15T09:30:00.000Z");
  assert.equal(parseSitecoreDate("00010101T000000Z"), undefined);
  assert.equal(parseSitecoreDate(""), undefined);
});
test("worst status wins", () => assert.equal(worst(["live", "waiting", "not-published"]), "not-published"));

test("endpoint-only URL differences are ignored, real ones kept", () => {
  const preview = '<image src="https://xmc-a.sitecorecloud.io/-/media/Project/Site/Hero.ashx?rev=1&amp;h=2" />';
  const live = '<image src="https://edge.sitecorecloud.io/tenant1/media/project/site/hero.jpg?h=2&amp;iar=0" />';
  assert.equal(normalizeValue(preview), normalizeValue(live));
  assert.notEqual(normalizeValue(preview), normalizeValue(live.replace("hero.jpg", "other.jpg")));
  assert.notEqual(normalizeValue("https://a.com/x"), normalizeValue("https://b.com/x"));
  assert.notEqual(normalizeValue("https://a.com/media/x.pdf"), normalizeValue("https://b.com/media/x.pdf"));
  assert.equal(
    normalizeValue("{A58AAB49-FE07-4AA5-B03F-927C581E74D7}"),
    normalizeValue("a58aab49fe074aa5b03f927c581e74d7"),
  );
});
test("field differences skip standard fields and include missing ones", () => {
  const d = diffFields(
    [
      { name: "Title", value: "New" },
      { name: "__Updated", value: "2" },
    ],
    [
      { name: "Title", value: "Old" },
      { name: "Gone", value: "x" },
    ],
  );
  assert.deepEqual(
    d.map((x) => x.field),
    ["Title", "Gone"],
  );
  assert.equal(diffFields([{ name: "A", value: "" }], []).length, 0);
});
