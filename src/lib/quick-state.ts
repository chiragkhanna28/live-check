import { readFacts } from "./check-page.ts";
import { normalizeId } from "./layout.ts";
import { type PageState, stateOf } from "./page-state.ts";
import type { Reads } from "./reads.ts";
import { itemRestriction, versionRestriction } from "./verdict.ts";

/**
 * A first status for many pages at little cost: only whether the page itself is
 * live and what holds it back. Content is not read, so it never says "Published".
 */
export async function quickStates(reads: Reads, pageIds: string[], language: string, now = new Date()): Promise<Map<string, PageState>> {
  const ids = pageIds.map(normalizeId);
  const errors = new Set<string>();
  const [facts, live] = await Promise.all([
    readFacts(reads, ids, language, now, (_, e) => errors.add(e.message)),
    reads.onLive(language).many(ids, (e) => errors.add(e.message)),
  ]);
  return new Map(
    ids.map((id) => {
      const f = facts.get(id);
      const l = live.get(id);
      if (!f || l === undefined) return [id, stateOf("unknown", "", [...errors][0])];
      if (!f.hasVersion) return [id, stateOf("no-version")];
      const blocked = itemRestriction(f, now);
      const pending = versionRestriction(f, now);
      const draft = Boolean(f.workflow && !f.workflow.final);
      if (l === null) return [id, stateOf(blocked ? "held" : draft ? "draft" : pending ? "held" : "not-published")];
      if (blocked) return [id, stateOf("should-not-be-live")];
      return [id, stateOf(draft ? "new-draft" : pending ? "held" : "page-live")];
    }),
  );
}
