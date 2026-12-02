import type { ApplicationContext, ClientSDK } from "@sitecore-marketplace-sdk/client";

/**
 * Development only: a fake SitecoreAI host with made-up content, to look at the
 * UI outside SitecoreAI (`/panel?mock=1`). `/site?mock=1&pages=1000` adds that many pages. Never loaded in production builds.
 */
const PAGE = "11111111111111111111111111111111";
const HOME = "22222222222222222222222222222222";
const HERO = "33333333333333333333333333333333";
const PROMO = "44444444444444444444444444444444";
const PRODUCT = "66666666666666666666666666666666";
const CATEGORY = "77777777777777777777777777777777";
const FEATURE_1 = "88888888888888888888888888888888";
const FEATURE_2 = "99999999999999999999999999999999";
const DRAFT_PAGE = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaab";
const NEW_PAGE = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaac";
const DRAFT = "55555555555555555555555555555555";
const base = "/sitecore/content/demo/site";
const bulkId = (n: number) => `b${String(n).padStart(31, "0")}`;
const isBulk = (id: string) => /^b0\d{30}$/.test(id);
const bulkName = (id: string) => `Page ${Number(id.slice(1))}`;

const authoring: Record<string, Record<string, unknown>> = {
  [HOME]: { name: "Home", path: `${base}/Home` },
  [PAGE]: { name: "Summer sale", path: `${base}/Home/Summer sale` },
  [DRAFT_PAGE]: { name: "Winter sale", path: `${base}/Home/Winter sale`, state: { value: `{${DRAFT}}` } },
  [NEW_PAGE]: { name: "About us", path: `${base}/Home/About us` },
  [HERO]: { name: "Hero banner", path: `${base}/Data/Hero banner`, state: { value: `{${DRAFT}}` } },
  [PROMO]: { name: "Promo card", path: `${base}/Data/Promo card` },
  [PRODUCT]: { name: "Universal life", path: `${base}/Data/Universal life` },
  [CATEGORY]: { name: "Annuities", path: `${base}/Global Data/Annuities` },
  [FEATURE_1]: { name: "Death Benefit", path: `${base}/Global Data/Death Benefit` },
  [FEATURE_2]: { name: "Lifetime Income", path: `${base}/Global Data/Lifetime Income` },
  [DRAFT]: { name: "Draft", path: "/sitecore/system/Workflows/Demo/Draft", final: { value: "" } },
};
const latest: Record<string, Record<string, string>> = {
  [HOME]: { Title: "Home" },
  [PAGE]: { Title: "Summer sale" },
  [DRAFT_PAGE]: { Title: "Winter sale" },
  [NEW_PAGE]: { Title: "About us" },
  [HERO]: { Text: "Save 30% this week" },
  [PROMO]: { Text: "Free delivery" },
  [PRODUCT]: { Title: "Universal life" },
  [CATEGORY]: { Title: "Annuities" },
  [FEATURE_1]: { Title: "Death Benefit" },
  [FEATURE_2]: { Title: "Lifetime Income" },
};
const live: Record<string, Record<string, string>> = { ...latest, [HERO]: { Text: "Save 20% this week" } };
for (const id of [DRAFT_PAGE, NEW_PAGE, PROMO, FEATURE_2]) delete live[id];
/** French: the page was never published. German: the page has no version. */
const inLanguage = (id: string, lang: unknown) => !(id === PAGE && lang === "de-DE");

function graphql(endpoint: string, query: string, vars: Record<string, unknown>): Record<string, unknown> {
  if (query.includes("__type")) return { __type: { fields: [{ name: "id", args: [] }, { name: "fields", args: [{ name: "ownFields" }] }] } };
  const isLive = endpoint === "xmc.live.graphql";
  if (query.includes("layout(")) {
    const isHome = vars.routePath === "/";
    const bulk = /\/Page (\d+)$/.exec(String(vars.routePath))?.[1];
    if (vars.language === "de-DE" || (isLive && vars.language === "fr-FR")) return { layout: { item: null } };
    const track = (uid: string, componentName: string, dataSource: string) => ({ uid: uid.repeat(32), componentName, dataSource, params: { FieldNames: componentName === "Hero" && !isLive ? "Wide" : "Default" }, fields: {} });
    const picked = (id: string) => ({ id, fields: {} });
    const product = {
      ...track("d", "ProductHighlight", PRODUCT),
      fields: { Category: picked(CATEGORY), Features: [picked(FEATURE_1), picked(FEATURE_2)] },
    };
    if (bulk) {
      const own = [track("b", "Promo", PROMO), track("a", "Hero", HERO)];
      return { layout: { item: { rendered: { sitecore: { route: { itemId: bulkId(Number(bulk)), placeholders: { "headless-main": own } } } } } } };
    }
    const main = isHome ? [] : [track("a", "Hero", HERO), track("b", "Promo", PROMO), product, ...(isLive ? [] : [track("c", "Countdown", "")])];
    return { layout: { item: { rendered: { sitecore: { route: { itemId: isHome ? HOME : PAGE, placeholders: { "headless-main": main } } } } } } };
  }
  const out: Record<string, unknown> = {};
  if (query.includes("PageLayoutFields")) return { item: { shared: { value: "" }, final: { value: "a".repeat(32) + "c".repeat(32) } } };
  if (endpoint === "xmc.authoring.graphql") {
    const read = (key: string) => {
      const item = isBulk(key) ? { name: bulkName(key), path: `${base}/Home/${bulkName(key)}` } : authoring[key];
      return item ? { itemId: key, fields: inLanguage(key, vars.lang) ? {} : null, updated: { value: "20261201T090000Z" }, ...item } : null;
    };
    for (const [k, v] of Object.entries(vars)) if (/^k\d+$/.test(k)) out[k] = read(String(v));
    if (typeof vars.id === "string") out.item = read(vars.id);
    return out;
  }
  const read = (id: string) => {
    const fields = isBulk(id) ? { Title: bulkName(id) } : (isLive ? live : latest)[id];
    if (!fields || !inLanguage(id, vars.lang) || (isLive && id === PAGE && vars.lang === "fr-FR")) return null;
    return { id, fields: Object.entries(fields).map(([name, value]) => ({ name, value })), updated: { value: "20261201T090000Z" } };
  };
  for (const [k, v] of Object.entries(vars)) if (/^p\d+$/.test(k)) out[`i${k.slice(1)}`] = read(String(v));
  if (typeof vars.id === "string") out.item = read(vars.id);
  return out;
}

const site = { id: "s1", name: "demo", displayName: "Demo site", supportedLanguages: ["en", "fr-FR", "de-DE"], hosts: [{ homePageId: HOME }] };

const client = {
  query: async (key: string, options?: { onSuccess?: (data: unknown) => void }) => {
    if (key === "pages.context") {
      const data = {
        pageInfo: { id: PAGE, name: "Summer sale", language: "en" },
        siteInfo: { name: "demo", startItemId: HOME, supportedLanguages: site.supportedLanguages },
      };
      options?.onSuccess?.(data);
      return { data };
    }
    if (key === "xmc.sites.listSites") return { data: { data: [site] } };
    if (key === "xmc.sites.retrieveSite") return { data: { data: site } };
    if (key === "xmc.sites.listPageChildren") {
      const page = (id: string, name: string) => ({ id, name, hasPresentation: true, hasChildren: false });
      const total = Number(new URLSearchParams(window.location.search).get("pages") ?? 0);
      const bulk = Array.from({ length: total }, (_, i) => page(bulkId(i + 1), `Page ${i + 1}`));
      return { data: { data: [page(PAGE, "Summer sale"), page(DRAFT_PAGE, "Winter sale"), page(NEW_PAGE, "About us"), ...bulk] } };
    }
    return { data: { data: [] } };
  },
  mutate: async (key: string, options: { params: { body: { query: string; variables: Record<string, unknown> } } }) => {
    await new Promise((r) => setTimeout(r, 100));
    return { data: { data: graphql(key, options.params.body.query, options.params.body.variables) } };
  },
  subscribe: () => () => {},
};

export const mockClient = client as unknown as ClientSDK;
export const mockContext = {
  id: "mock",
  url: "",
  resourceAccess: [{ resourceId: "xmcloud", tenantId: "mock", context: { live: "live", preview: "preview" } }],
} as unknown as ApplicationContext;
