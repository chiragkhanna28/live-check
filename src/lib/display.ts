/** Turns raw field values into text an author recognises. Display only; comparing uses compare.ts. */

const ENTITIES: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&nbsp;": " " };
const decode = (s: string) => s.replace(/&(?:amp|lt|gt|quot|#39|nbsp);/g, (e) => ENTITIES[e] ?? e);

const stripTags = (value: string) =>
  decode(value.replace(/<(?:br|\/p|\/div|\/li|\/h[1-6])\b[^>]*>/gi, "\n").replace(/<[^>]+>/g, ""))
    .replace(/[ \t]+/g, " ")
    .replace(/\s*\n\s*/g, "\n")
    .trim();

/** Rich text without its tags. Markup with no text (an image or link field) has none, so it stays as it is. */
export function plainText(value: string): string {
  return stripTags(value) || value.trim();
}

/** Both values have words, and the words are the same: only formatting, links or markup differ. */
export function sameWords(a: string | null, b: string | null): boolean {
  if (!a || !b) return false;
  const words = stripTags(a).replace(/\s+/g, " ");
  return words !== "" && words === stripTags(b).replace(/\s+/g, " ");
}

export interface Segment {
  text: string;
  changed: boolean;
}
export interface Comparison {
  /** Null: not there at all. Empty list: an empty value. */
  live: Segment[] | null;
  latest: Segment[] | null;
  formattingOnly: boolean;
}

const MAX_TOKENS = 500;
const MAX_SAME = 400;
const MAX_CHANGED = 400;

function shorten(segments: Segment[]): Segment[] {
  return segments.map(({ text, changed }, i) => {
    if (changed) return { text: text.length > MAX_CHANGED ? `${text.slice(0, MAX_CHANGED)}…` : text, changed };
    if (text.length <= MAX_SAME) return { text, changed };
    const half = MAX_SAME / 2;
    // Nothing changed on this side: keep the start of the text.
    if (segments.length === 1) return { text: `${text.slice(0, MAX_SAME)}…`, changed };
    const head = i === 0 ? "" : text.slice(0, half);
    const tail = i === segments.length - 1 ? "" : text.slice(-half);
    return { text: `${head}…${tail}`, changed };
  });
}

function push(list: Segment[], text: string, changed: boolean) {
  if (!text) return;
  const last = list.at(-1);
  if (last && last.changed === changed) last.text += text;
  else list.push({ text, changed });
}

/** Word-by-word difference (longest common subsequence). Long values are split only once, around the change. */
function diff(a: string[], b: string[]): [Segment[], Segment[]] {
  const left: Segment[] = [];
  const right: Segment[] = [];
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let end = 0;
  while (end < a.length - start && end < b.length - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
  const same = (words: string[]) => {
    push(left, words.join(""), false);
    push(right, words.join(""), false);
  };
  same(a.slice(0, start));
  const x = a.slice(start, a.length - end);
  const y = b.slice(start, b.length - end);
  if (x.length > MAX_TOKENS || y.length > MAX_TOKENS) {
    push(left, x.join(""), true);
    push(right, y.join(""), true);
  } else {
    const width = y.length + 1;
    const table = new Uint16Array((x.length + 1) * width);
    const at = (i: number, j: number) => table[i * width + j] ?? 0;
    for (let i = x.length - 1; i >= 0; i--) {
      for (let j = y.length - 1; j >= 0; j--) {
        table[i * width + j] = x[i] === y[j] ? at(i + 1, j + 1) + 1 : Math.max(at(i + 1, j), at(i, j + 1));
      }
    }
    let i = 0;
    let j = 0;
    while (i < x.length || j < y.length) {
      if (i < x.length && j < y.length && x[i] === y[j]) {
        same([x[i] as string]);
        i++;
        j++;
      } else if (j >= y.length || (i < x.length && at(i + 1, j) >= at(i, j + 1))) push(left, x[i++] as string, true);
      else push(right, y[j++] as string, true);
    }
  }
  if (end > 0) same(a.slice(a.length - end));
  return [left, right];
}

/** Tags are separate from words, so a changed tag doesn't mark the word next to it. */
const tokens = (s: string) => s.split(/(<[^>]+>|\s+)/).filter(Boolean);

export function compareText(liveRaw: string | null, latestRaw: string | null): Comparison {
  const formattingOnly = sameWords(liveRaw, latestRaw);
  // Same words: the markup is the difference, so show it.
  const text = (raw: string | null) => (raw === null ? null : formattingOnly ? raw.trim() : plainText(raw));
  const live = text(liveRaw);
  const latest = text(latestRaw);
  if (live === null || latest === null) {
    const whole = (s: string | null) => (s === null ? null : shorten(s ? [{ text: s, changed: true }] : []));
    return { live: whole(live), latest: whole(latest), formattingOnly };
  }
  const [left, right] = diff(tokens(live), tokens(latest));
  return { live: shorten(left), latest: shorten(right), formattingOnly };
}

/** "English : English" (as Sitecore returns it) → "English". */
export function languageName(name: string): string {
  const [first, second, ...rest] = name.split(" : ");
  return first && first === second && rest.length === 0 ? first : name;
}

/** "ContentBlock" → "Content Block". */
export function readableName(name: string): string {
  return name.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/[-_]+/g, " ");
}
