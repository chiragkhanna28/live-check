import assert from "node:assert/strict";
import test from "node:test";
import { type Segment, compareText, languageName, plainText, sameWords } from "./display.ts";

const changed = (s: Segment[] | null) => s?.filter((x) => x.changed).map((x) => x.text);
const all = (s: Segment[] | null) => s?.map((x) => x.text).join("");

test("rich text is shown as text, image markup stays", () => {
  assert.equal(plainText("<p>Save &amp; <strong>win</strong></p><p>Now</p>"), "Save & win\nNow");
  assert.equal(plainText('<image mediaid="x" />'), '<image mediaid="x" />');
});

test("only the changed words are marked", () => {
  const c = compareText("<p>Save 20% this week</p>", "<p>Save 30% this week</p>");
  assert.deepEqual(changed(c.live), ["20%"]);
  assert.deepEqual(changed(c.latest), ["30%"]);
  assert.equal(all(c.latest), "Save 30% this week");
  assert.equal(c.formattingOnly, false);
});

test("several separate changes are marked separately", () => {
  const c = compareText("one two three four five", "ONE two three four FIVE");
  assert.deepEqual(changed(c.latest), ["ONE", "FIVE"]);
});

test("added words leave the other side unmarked", () => {
  const c = compareText("a a", "a a a");
  assert.deepEqual(changed(c.live), []);
  assert.equal(all(c.latest), "a a a");
});

test("formatting only: just the tags are marked", () => {
  const c = compareText("For more than a century.", '<div class="ck-content"><p>For more than a century.</p></div>');
  assert.equal(c.formattingOnly, true);
  assert.deepEqual(changed(c.live), []);
  assert.deepEqual(changed(c.latest), ['<div class="ck-content"><p>', "</p></div>"]);
});

test("same words needs words", () => {
  assert.equal(sameWords('<image mediaid="a" />', '<image mediaid="b" />'), false);
  assert.equal(sameWords("<p>Hi</p>", "<p>Ho</p>"), false);
  assert.equal(sameWords(null, "x"), false);
});

test("missing and empty values", () => {
  assert.equal(compareText(null, "x").live, null);
  assert.deepEqual(compareText("", "x").live, []);
});

test("very long values stay bounded", () => {
  const c = compareText(`${"word ".repeat(3000)}a`, `${"other ".repeat(3000)}b`);
  assert.ok((all(c.latest)?.length ?? 0) < 1000);
});

test("language names", () => {
  assert.equal(languageName("English : English"), "English");
  assert.equal(languageName("French (France) : français (France)"), "French (France) : français (France)");
});

test("a side without changes keeps its text, however long", () => {
  const long = "word ".repeat(300).trim();
  const c = compareText(long, `<div class="ck-content"><p>${long}</p></div>`);
  assert.ok(all(c.live)?.startsWith("word word word"));
  assert.ok((all(c.live)?.length ?? 0) > 300);
  const normal = "x ".repeat(150).trim();
  assert.equal(all(compareText(normal, `<p>${normal}</p>`).live), normal);
});
