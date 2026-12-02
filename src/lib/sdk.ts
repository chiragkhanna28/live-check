/**
 * Reads results of Marketplace SDK calls. Failures arrive in two shapes and
 * neither throws (checked in SDK 0.5.0):
 *  - the SDK call failed:  { data: undefined, error }            (client.query)
 *  - the API call failed:  { data: { error, request, response } } (client.query)
 *                          { error, request, response }           (client.mutate)
 */
export class SdkError extends Error {
  readonly status?: number;
  constructor(message: string, status?: number) {
    super(message);
    this.name = "SdkError";
    this.status = status;
  }
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);

function messageOf(error: unknown): string {
  if (typeof error === "string") {
    // An HTML error page says nothing useful.
    return /<html|<!doctype/i.test(error) ? "" : error.trim().slice(0, 300);
  }
  if (!isObj(error)) return "";
  for (const key of ["detail", "message", "title", "error_description", "error"]) {
    const nested = messageOf(error[key]);
    if (nested) return nested;
  }
  return "";
}

function fail(error: unknown, status?: number): never {
  const message = messageOf(error) || "Sitecore returned an error without a message.";
  throw new SdkError(status ? `${message} (HTTP ${status})` : message, status);
}

/** The API response of an `xmc.*` call, or throws SdkError. */
export function unwrap<T>(res: unknown): T {
  if (!isObj(res)) fail("The SDK returned no result.");
  const statusOf = (v: Obj) => (isObj(v.response) && typeof v.response.status === "number" ? v.response.status : undefined);
  const outerStatus = statusOf(res);
  if (res.error !== undefined && res.error !== null) fail(res.error, outerStatus);
  if (outerStatus !== undefined && outerStatus >= 400) fail(undefined, outerStatus);
  const inner = res.data;
  if (!isObj(inner)) fail("Sitecore returned no data.");
  const status = statusOf(inner);
  if (inner.error !== undefined && inner.error !== null) fail(inner.error, status);
  if (status !== undefined && status >= 400) fail(undefined, status);
  if (inner.data === undefined || inner.data === null) fail("Sitecore returned no data.", status);
  return inner.data as T;
}

/** Same, for list endpoints: anything but a list is an error, never an empty list. */
export function unwrapList<T>(res: unknown): T[] {
  const data = unwrap<unknown>(res);
  if (!Array.isArray(data)) throw new SdkError("Sitecore returned an unexpected response instead of a list.");
  return data as T[];
}
