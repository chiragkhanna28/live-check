import type { ClientSDK } from "@sitecore-marketplace-sdk/client";
import { SdkError, unwrap } from "./sdk.ts";

/** Read-only GraphQL access. The check logic depends on this only, so it can be tested without Sitecore. */
export type Query = <T>(query: string, variables: Record<string, unknown>) => Promise<T>;
export interface Api {
  authoring: Query;
  preview: Query;
  live: Query;
}

/** The endpoint understood the request and rejected the query itself (e.g. an unknown field). */
export class GraphQLError extends Error {}

const MAX_CONCURRENT = 4;
/** Experience Edge allows 80 requests per second, shared with the live website; stay far below it. */
const MIN_GAP_MS = 100;
const RETRIES = 3;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Runs at most maxConcurrent tasks at once, started at least minGapMs apart. Urgent tasks go before the waiting ones. */
export function createLimiter(maxConcurrent = MAX_CONCURRENT, minGapMs = MIN_GAP_MS) {
  let active = 0;
  let nextStart = 0;
  const waiting: (() => void)[] = [];
  return async <T>(task: () => Promise<T>, urgent = false): Promise<T> => {
    if (active >= maxConcurrent) {
      await new Promise<void>((resolve) => (urgent ? waiting.unshift(resolve) : waiting.push(resolve)));
    } else active++;
    try {
      const now = Date.now();
      const start = Math.max(now, nextStart);
      nextStart = start + minGapMs;
      if (start > now) await sleep(start - now);
      return await task();
    } finally {
      // Hand the slot straight to the next waiter, so the count can't overshoot.
      const next = waiting.shift();
      if (next) next();
      else active--;
    }
  };
}

const isTemporary = (e: unknown) =>
  (e instanceof SdkError && [429, 502, 503, 504].includes(e.status ?? 0)) ||
  /\b(429|502|503|504)\b|too many requests|timed? ?out/i.test((e as Error)?.message ?? "");
const limit = createLimiter();

interface Payload<T> {
  data?: T | null;
  errors?: { message?: string }[];
}

/** GraphQL bodies have their own `data` and `errors`; an error body (HTTP 4xx) can carry `errors` too. */
export function graphqlPayload<T>(res: unknown): Payload<T> {
  type Failed = { error?: { errors?: { message?: string }[] }; errors?: unknown; response?: { status?: number } };
  const outer = res as (Failed & { data?: Failed }) | undefined;
  const inner = outer?.data;
  for (const level of [outer, inner]) {
    const rejected = level?.error?.errors?.[0]?.message;
    const status = level?.response?.status;
    if (rejected && (status === undefined || status === 400)) throw new GraphQLError(rejected);
  }
  if (inner && Array.isArray(inner.errors)) return inner as Payload<T>;
  const body = unwrap<Payload<T> | T>(res);
  // Already unwrapped once by the SDK, or the GraphQL body itself.
  const isBody = typeof body === "object" && body !== null && ("data" in body || "errors" in body);
  return isBody ? (body as Payload<T>) : { data: body as T };
}

type Endpoint = "xmc.authoring.graphql" | "xmc.preview.graphql" | "xmc.live.graphql";

/** `urgent`: for what the user is waiting for, so it isn't held up by a running scan. `signal`: stops sending requests. */
export function createApi(client: ClientSDK, ids: { live: string; preview: string }, urgent = false, signal?: AbortSignal): Api {
  const call =
    (endpoint: Endpoint, sitecoreContextId: string): Query =>
    async <T>(query: string, variables: Record<string, unknown>) => {
      // LiveCheck is read-only. (The SDK sends GraphQL reads through client.mutate.)
      if (/^\s*mutation\b/i.test(query)) throw new Error("LiveCheck is read-only.");
      for (let attempt = 0; ; attempt++) {
        try {
          return await limit(async () => {
            // A stopped scan sends nothing more, even what was already waiting.
            if (signal?.aborted) throw new Error("Stopped.");
            const res = await client.mutate(endpoint, {
              params: { query: { sitecoreContextId }, body: { query, variables } },
            });
            const payload = graphqlPayload<T>(res);
            if (payload.errors?.length) throw new GraphQLError(payload.errors[0]?.message ?? "GraphQL error");
            if (!payload.data) throw new Error("SitecoreAI returned no data.");
            return payload.data;
          }, urgent);
        } catch (e) {
          if (attempt >= RETRIES || e instanceof GraphQLError || !isTemporary(e)) throw e;
          await sleep(500 * 2 ** attempt);
        }
      }
    };
  return {
    authoring: call("xmc.authoring.graphql", ids.live),
    preview: call("xmc.preview.graphql", ids.preview),
    live: call("xmc.live.graphql", ids.live),
  };
}
