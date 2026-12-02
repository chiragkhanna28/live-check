import assert from "node:assert/strict";
import test from "node:test";
import type { ItemResult, PageResult } from "./check-page.ts";
import { NO_CHANGES } from "./components.ts";
import { contentGroups, sourceLabel, sourceText } from "./groups.ts";
import { readLayout } from "./layout.ts";
import type { Status } from "./verdict.ts";

const id = (n: number) => String(n).repeat(32);
const rendered = (fields: unknown) => ({
  sitecore: {
    route: {
      itemId: id(1),
      placeholders: { main: [{ uid: id(9), componentName: "ProductHighlight", dataSource: `{${id(2)}}`, fields }] },
    },
  },
});
const picked = (n: number) => ({ id: id(n), fields: { Title: { value: "x" } } });
const FIELDS = { Title: { value: "t" }, Category: picked(3), Features: [picked(4), picked(5)] };

function result(fields: unknown, statuses: Record<number, Status> = {}, changed: number[] = []): PageResult {
  const model = readLayout(rendered(fields));
  const items = [...model.items.keys()].map((key): ItemResult => {
    const n = Number(key[0]);
    const status = statuses[n] ?? "not-published";
    return {
      status,
      id: key,
      name: `Item ${n}`,
      path: "",
      isPage: n === 1,
      reason: `why ${status}`,
      next: "Publish this item in en.",
      components: [],
      uses: model.uses.get(key) ?? [],
      formattingOnly: false,
      differences: changed.includes(n) ? [{ field: "Title", live: "a", latest: "b" }] : [],
    };
  });
  return {
    page: { id: id(1), name: "Home", siteName: "s", homeId: id(1), path: "/p" },
    language: "en",
    checkedAt: "",
    status: "changed",
    items,
    components: NO_CHANGES,
    notes: [],
  };
}
const view = (r: PageResult) =>
  contentGroups(r).map((g) => ({
    title: g.title,
    content: g.datasource?.name,
    bunches: g.bunches.map((b) => [b.next, ...b.rows.map((x) => `${x.source}: ${x.items.map((i) => i.name).join(", ")}`)]),
  }));
const find = (r: PageResult, n: number) => r.items.find((i) => i.id === id(n)) as ItemResult;

test("one component is one group, with the field of each item and one next step", () =>
  assert.deepEqual(view(result(FIELDS)), [
    {
      title: "Product Highlight",
      content: "Item 2",
      bunches: [["Publish these 4 items in en.", "Main content: Item 2", "Category field: Item 3", "Features field: Item 4, Item 5"]],
    },
  ]));

test("live items are left out, and the component still says what it shows", () =>
  assert.deepEqual(view(result(FIELDS, { 2: "live", 3: "live", 4: "live" })), [
    { title: "Product Highlight", content: "Item 2", bunches: [['Publish "Item 5" in en.', "Features field: Item 5"]] },
  ]));

test("different problems and changed fields are not combined", () => {
  const [group] = contentGroups(result(FIELDS, { 3: "waiting", 4: "changed", 5: "changed" }, [4, 5]));
  assert.deepEqual(
    group?.bunches.map((b) => b.items.map((i) => i.name)),
    [["Item 2"], ["Item 4"], ["Item 5"], ["Item 3"]],
  );
  assert.equal(group?.status, "not-published");
});

test("GraphQL-shaped contents give the same fields, without wrapper names", () => {
  const gql = {
    data: {
      datasource: { id: id(2), fields: {}, category: { targetItem: picked(3) }, features: { targetItems: [picked(4), picked(5)] } },
    },
  };
  assert.deepEqual(view(result(gql))[0]?.bunches, [
    ["Publish these 4 items in en.", "Main content: Item 2", "Category field: Item 3", "Features field: Item 4, Item 5"],
  ]);
});

test("content and its image are one entry with one next step", () => {
  const r = result(FIELDS, { 3: "live", 4: "live" });
  find(r, 5).reason = "Visitors can't see this image: it is not on the live site yet.";
  const [group] = contentGroups(r);
  assert.equal(group?.bunches.length, 1);
  assert.equal(group?.bunches[0]?.reason, "Visitors can't see these 2 items yet: they were not found on the live site.");
  assert.equal(group?.bunches[0]?.next, "Publish these 2 items in en.");
});

test("a nested item names the whole chain", () => {
  const nested = { Features: [{ id: id(4), fields: { IconSet: picked(5) } }] };
  assert.equal(sourceText(find(result(nested), 5)), "Product Highlight › Features › Icon Set field");
});

test("an unknown field is never guessed", () => {
  assert.equal(sourceLabel(undefined), "Linked content");
  assert.equal(sourceLabel(find(result({ items: [picked(3)] }), 3).uses[0]), "Linked content");
});

test("an item that only the live page uses says so", () =>
  assert.equal(
    sourceLabel({ component: "A", dataSource: "", isDatasource: false, field: "Features", liveOnly: true }),
    "Features field (live version only)",
  ));

test("with a live datasource, the card says exactly what is missing", () => {
  const [one] = contentGroups(result(FIELDS, { 2: "live", 3: "live", 4: "live" }));
  assert.equal(one?.datasourceLive, true);
  assert.equal(one?.bunches[0]?.reason, "1 item picked in the Features field is not on the live site yet.");
  const [more] = contentGroups(result(FIELDS, { 2: "live" }));
  assert.equal(more?.bunches[0]?.reason, "3 items picked in the Category field and Features field are not on the live site yet.");
  const [none] = contentGroups(result(FIELDS));
  assert.equal(none?.datasourceLive, false);
  assert.equal(none?.bunches[0]?.reason, "why not-published");
  const [changed] = contentGroups(result(FIELDS, { 2: "live", 3: "live", 4: "live", 5: "waiting" }));
  assert.equal(changed?.bunches[0]?.reason, "why waiting");
});
