import assert from "node:assert/strict";
import test from "node:test";
import { SdkError, unwrap, unwrapList } from "./sdk.ts";

test("returns the API response", () => {
  assert.deepEqual(unwrapList({ data: { data: [1], response: { status: 200 } } }), [1]);
});

test("a failed API call throws with its message and status", () => {
  const res = { status: "success", data: { error: { title: "Bad request", detail: "No tenant" }, request: {}, response: { status: 403 } } };
  assert.throws(
    () => unwrap(res),
    (e) => e instanceof SdkError && e.status === 403 && e.message === "No tenant (HTTP 403)",
  );
});

test("an empty error body still throws", () => {
  assert.throws(() => unwrap({ data: { error: {}, response: { status: 401 } } }), /HTTP 401/);
});

test("a failed SDK call throws", () => {
  assert.throws(() => unwrap({ data: undefined, error: new Error("Request timed out") }), /timed out/);
});

test("a missing or wrong response is never an empty list", () => {
  assert.throws(() => unwrapList(undefined), SdkError);
  assert.throws(() => unwrapList({ data: {} }), SdkError);
  assert.throws(() => unwrapList({ data: { data: { items: [] } } }), /instead of a list/);
});

test("GraphQL results and errors", async () => {
  const { GraphQLError, graphqlPayload } = await import("./api.ts");
  assert.deepEqual(graphqlPayload({ data: { data: { data: { item: 1 } }, response: { status: 200 } } }).data, { item: 1 });
  assert.deepEqual(graphqlPayload({ data: { data: { item: 1 } } }).data, { item: 1 });
  assert.equal(graphqlPayload({ data: { data: { errors: [{ message: "bad field" }] } } }).errors?.[0]?.message, "bad field");
  assert.throws(() => graphqlPayload({ data: { error: { errors: [{ message: "bad field" }] }, response: { status: 400 } } }), GraphQLError);
  assert.throws(() => graphqlPayload({ data: { error: { message: "slow down" }, response: { status: 429 } } }), SdkError);
  // client.mutate: the error is one level higher.
  assert.throws(() => graphqlPayload({ error: { errors: [{ message: "bad field" }] }, response: { status: 400 } }), GraphQLError);
  assert.throws(
    () => graphqlPayload({ error: { message: "slow down" }, response: { status: 429 } }),
    (e) => e instanceof SdkError && e.status === 429,
  );
});
