import type { ClientSDK } from "@sitecore-marketplace-sdk/client";
import { languageName } from "./display";
import { unwrap, unwrapList } from "./sdk";

/** Sites and page tree, through the supported Sites API (xmc.sites.*). */
export interface SiteOption {
  id: string;
  name: string;
  displayName: string;
  /** The site's supported languages (Site settings → Localization), in the site's order. */
  languages: string[];
  /** Display names by language code, e.g. "fr-FR" → "French (France)". */
  languageNames: Record<string, string>;
  homePageId?: string;
}

export interface SitePage {
  id: string;
  name: string;
  displayName?: string;
  path?: string;
}

/** Display names of the environment's languages (xmc.sites.listLanguages), code → name. Never fails. */
async function environmentLanguages(client: ClientSDK, contextId: string): Promise<Map<string, string>> {
  type Language = {
    name?: string | null;
    iso?: string | null;
    displayName?: string | null;
    englishName?: string | null;
  };
  try {
    const res = await client.query("xmc.sites.listLanguages", { params: { query: { sitecoreContextId: contextId } } });
    const list = unwrapList<Language>(res);
    const out = new Map<string, string>();
    for (const l of list) {
      const code = l.name || l.iso;
      if (code) out.set(code, l.displayName || l.englishName || code);
    }
    return out;
  } catch {
    return new Map();
  }
}

export async function listSites(client: ClientSDK, contextId: string): Promise<SiteOption[]> {
  type Site = {
    id?: string | null;
    name?: string | null;
    displayName?: string | null;
    /** Languages the site has content in. */
    languages?: string[] | null;
    /** Site settings → Localization → Supported languages. */
    supportedLanguages?: string[] | null;
    hosts?: { homePageId?: string | null }[] | null;
  };
  /** Supported languages first (the site setting), then any other language the site has content in. */
  const siteLanguages = (s: Site | undefined) => [...(s?.supportedLanguages ?? []), ...(s?.languages ?? [])];
  const [res, envLanguages] = await Promise.all([
    client.query("xmc.sites.listSites", { params: { query: { sitecoreContextId: contextId } } }),
    environmentLanguages(client, contextId),
  ]);
  const sites = unwrapList<Site>(res).filter((s): s is Site & { id: string; name: string } =>
    Boolean(s.id && s.name),
  );
  // The list can carry a partial language list; the site's own record has its supported
  // languages (Site settings → Localization). Read it per site, falling back to the list.
  const full = await Promise.all(
    sites.slice(0, 50).map((s) =>
      client
        .query("xmc.sites.retrieveSite", {
          params: { path: { siteId: s.id }, query: { sitecoreContextId: contextId } },
        })
        .then((r) => {
          const site = unwrap<Site>(r);
          return siteLanguages(site);
        })
        .catch(() => [] as string[]),
    ),
  );
  return sites
    .map((s, i) => {
      const found = full[i]?.length ? full[i] : siteLanguages(s);
      const languages = [...new Set(found.length ? found : ["en"])];
      const languageNames: Record<string, string> = {};
      for (const code of languages) languageNames[code] = languageName(envLanguages.get(code) ?? code);
      return {
        id: s.id,
        name: s.name,
        displayName: s.displayName || s.name,
        languages,
        languageNames,
        homePageId: s.hosts?.find((h) => h.homePageId)?.homePageId ?? undefined,
      };
    })
    .sort((a, b) => a.displayName.localeCompare(b.displayName));
}

/** One page in the site tree, from the SitecoreAI Sites API. */
export interface PageNode extends SitePage {
  hasChildren: boolean;
  hasPresentation: boolean;
}

/** Child pages of a page (xmc.sites.listPageChildren), for the tree and for scanning. */
export async function listChildren(
  client: ClientSDK,
  contextId: string,
  siteId: string,
  pageId: string,
  language: string,
): Promise<PageNode[]> {
  type PageResponse = {
    id?: string | null;
    name?: string | null;
    displayName?: string | null;
    path?: string | null;
    hasPresentation?: boolean;
    hasChildren?: boolean;
  };
  const res = await client.query("xmc.sites.listPageChildren", {
    params: { path: { siteId, pageId }, query: { language, sitecoreContextId: contextId } },
  });
  return unwrapList<PageResponse>(res)
    .filter((c): c is PageResponse & { id: string } => Boolean(c.id))
    .map((c) => ({
      id: c.id,
      name: c.name ?? c.id,
      displayName: c.displayName ?? undefined,
      path: c.path ?? undefined,
      hasChildren: Boolean(c.hasChildren),
      hasPresentation: c.hasPresentation !== false,
    }));
}

/** The start page and, when asked, every page below it (up to `limit`). */
export async function listPages(
  client: ClientSDK,
  contextId: string,
  siteId: string,
  start: PageNode,
  includeChildren: boolean,
  language: string,
  limit: number,
  signal: AbortSignal,
): Promise<{ pages: PageNode[]; truncated: boolean }> {
  const pages: PageNode[] = start.hasPresentation ? [start] : [];
  if (!includeChildren) return { pages, truncated: false };
  const queue = [start.id];
  const seen = new Set(queue);
  while (queue.length > 0 && !signal.aborted) {
    const parent = queue.shift() as string;
    for (const child of await listChildren(client, contextId, siteId, parent, language)) {
      if (seen.has(child.id)) continue;
      seen.add(child.id);
      if (child.hasPresentation) {
        if (pages.length >= limit) return { pages, truncated: true };
        pages.push(child);
      }
      if (child.hasChildren) queue.push(child.id);
    }
  }
  return { pages, truncated: false };
}
