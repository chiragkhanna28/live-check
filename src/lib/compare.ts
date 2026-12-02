/**
 * Compares field values of the same item from Experience Edge preview (latest
 * content) and Experience Edge live (what visitors get). Differences that only
 * come from the endpoint (hosts, media URLs, ID format) are removed first, so
 * they are not reported as unpublished changes.
 */
export interface EdgeField {
  name: string;
  value: string | null;
}
export interface FieldDifference {
  field: string;
  /** Null when the field is absent from that endpoint. */
  latest: string | null;
  live: string | null;
}

const ID = /\{?\b[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}\b\}?/gi;
const URL_LIKE = /(?:https?:)?\/\/[^\s"'<>()]+|\/-\/(?:jss)?media\/[^\s"'<>()]+/gi;
/** Preview: /-/media/…  Live: /{tenant}/media/… */
const MEDIA = /^\/(?:-\/(?:jss)?media|[^/]+\/media)\//i;

function normalizeUrl(raw: string): string {
  try {
    const url = new URL(raw.replace(/&amp;/g, "&"), "https://relative.invalid");
    const path = decodeURIComponent(url.pathname);
    // Sitecore hosts differ per endpoint; any other host is real content.
    const sitecore = url.hostname === "relative.invalid" || /(^|\.)sitecorecloud\.io$/i.test(url.hostname);
    if (sitecore && MEDIA.test(path)) {
      // Preview may serve .ashx where live serves the real extension; size and revision parameters also differ.
      return `media:${path.replace(MEDIA, "").replace(/\.[a-z0-9]{2,5}$/i, "").toLowerCase()}`;
    }
    return `${sitecore ? "" : url.origin}${path}${url.search}${url.hash}`;
  } catch {
    return raw;
  }
}

export function normalizeValue(value: string | null | undefined): string {
  return (value ?? "")
    .replace(/\r\n?/g, "\n")
    .replace(URL_LIKE, normalizeUrl)
    .replace(ID, (id) => id.replace(/[{}-]/g, "").toLowerCase())
    .trim();
}

/** Standard fields are skipped: Edge serves only a few, so a difference there says nothing about the content. */
export function diffFields(latest: EdgeField[], live: EdgeField[]): FieldDifference[] {
  const byName = (list: EdgeField[]) =>
    new Map(list.filter((f) => !f.name.startsWith("__")).map((f) => [f.name, f.value] as const));
  const a = byName(latest);
  const b = byName(live);
  return [...new Set([...a.keys(), ...b.keys()])]
    .filter((field) => normalizeValue(a.get(field)) !== normalizeValue(b.get(field)))
    .map((field) => ({ field, latest: a.get(field) ?? null, live: b.get(field) ?? null }));
}
