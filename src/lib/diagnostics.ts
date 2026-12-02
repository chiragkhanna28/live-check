import type { Api, Query } from "./api";
import type { ClientSDK } from "@sitecore-marketplace-sdk/client";
import { normalizeId } from "./layout";
import { unwrapList } from "./sdk";

/**
 * Connection check: confirms in a real environment every API shape LiveCheck
 * depends on. Read-only. The report holds schema names, counts and error
 * texts only: no content, Context IDs, item IDs, paths or user details.
 */
export interface Probe {
  name: string;
  ok: boolean;
  detail: string;
}

const scrub = (text: string) =>
  text
    .replace(/\{?[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}\}?/gi, "[id]")
    .replace(/https?:\/\/[^\s"']+/gi, "[url]")
    .replace(/\/sitecore\/[^\s"']*/gi, "[path]")
    .slice(0, 300);

interface TypeInfo {
  __type: { fields: { name: string; args: { name: string }[] }[] | null } | null;
}
const schema = async (query: Query, type: string, names: string[]) => {
  const data = await query<TypeInfo>("query T($name: String!) { __type(name: $name) { fields { name args { name } } } }", { name: type });
  const fields = data.__type?.fields;
  if (!fields) return `type ${type} not found`;
  return names
    .map((n) => {
      const f = fields.find((x) => x.name === n);
      return f ? `${n}(${f.args.map((a) => a.name).join(",")})` : `${n}: missing`;
    })
    .join("; ");
};

const EDGE_ITEM = `query I($id: String!, $lang: String!) {
  item(path: $id, language: $lang) { id fields(ownFields: false) { name value } updated: field(name: "__Updated") { value } }
}`;
interface EdgeItem {
  item: { fields: { name: string }[] | null; updated: { value: string | null } | null } | null;
}

export async function runDiagnostics(
  client: ClientSDK,
  ids: { live: string; preview: string },
  api: Api,
  found: { homeId: string; siteName: string; language: string } | undefined,
  onProbe: (probe: Probe) => void,
): Promise<void> {
  // Without a site, the probes that need one fail with "no item"; the rest still run.
  const target = found ?? { homeId: "", siteName: "", language: "en" };
  // Same ID form as the page check, so the probe proves what the check relies on.
  const edge = { id: normalizeId(target.homeId), lang: target.language };
  const updated: Record<string, string | null | undefined> = {};

  const layout = async (query: Query) => {
    const data = await query<{ layout: { item: { rendered: unknown } | null } | null }>(
      "query L($site: String!, $routePath: String!, $language: String!) { layout(site: $site, routePath: $routePath, language: $language) { item { rendered } } }",
      { site: target.siteName, routePath: "/", language: target.language },
    );
    return data.layout?.item?.rendered ? "layout returned" : "no layout";
  };
  const edgeItem = async (name: string, query: Query) => {
    const { item } = await query<EdgeItem>(EDGE_ITEM, edge);
    updated[name] = item?.updated?.value;
    return item ? `item returned; ${item.fields?.length ?? "no"} fields; __Updated ${item.updated?.value ? "present" : "missing"}` : "no item";
  };

  const sites = async (sitecoreContextId: string) => {
    const res = await client.query("xmc.sites.listSites", { params: { query: { sitecoreContextId } } });
    const list = unwrapList<{ hosts?: { homePageId?: string | null }[] | null }>(res);
    return `${list.length} sites; ${list.filter((s) => s.hosts?.some((h) => h.homePageId)).length} with a home page`;
  };
  const probes: [string, () => Promise<string>][] = [
    ["Sites: list with live ID", () => sites(ids.live)],
    ["Sites: list with preview ID", () => sites(ids.preview)],
    ["Authoring: Item schema", () => schema(api.authoring, "Item", ["itemId", "path", "version", "versions", "field", "fields", "workflow"])],
    ["Preview: Item schema", () => schema(api.preview, "Item", ["id", "path", "version", "field", "fields", "languages"])],
    ["Live: Item schema", () => schema(api.live, "Item", ["id", "path", "version", "field", "fields", "languages"])],
    ["Preview: home page layout", () => layout(api.preview)],
    ["Live: home page layout", () => layout(api.live)],
    ["Preview: home item with fields", () => edgeItem("preview", api.preview)],
    ["Live: home item with fields", () => edgeItem("live", api.live)],
    [
      "Authoring: publishing fields on home",
      async () => {
        const { item } = await api.authoring<{ item: Record<string, { value: string | null } | null> | null }>(
          `query A($id: ID!, $lang: String!) { item(where: { itemId: $id, language: $lang }) {
            never: field(name: "__Never publish") { value } hide: field(name: "__Hide version") { value }
            pub: field(name: "__Publish") { value } unpub: field(name: "__Unpublish") { value }
            from: field(name: "__Valid from") { value } to: field(name: "__Valid to") { value }
            state: field(name: "__Workflow state") { value } updated: field(name: "__Updated") { value } } }`,
          edge,
        );
        if (!item) throw new Error("home item not found");
        updated.authoring = item.updated?.value;
        return Object.entries(item)
          .map(([k, v]) => `${k}: ${v === null ? "field missing" : v.value ? "has value" : "empty"}`)
          .join("; ");
      },
    ],
    [
      "Update times comparable",
      async () => {
        const shape = (v: string | null | undefined) => (v ? v.replace(/\d/g, "0") : "none");
        return `format authoring ${shape(updated.authoring)}, preview ${shape(updated.preview)}, live ${shape(updated.live)}; authoring = live: ${updated.authoring === updated.live}`;
      },
    ],
  ];
  for (const [name, probe] of probes) {
    try {
      onProbe({ name, ok: true, detail: scrub(await probe()) });
    } catch (e) {
      onProbe({ name, ok: false, detail: scrub((e as Error).message) });
    }
  }
}
