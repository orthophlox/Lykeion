import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

test("GET /health returns service health without requiring secrets", async () => {
  const response = await worker.fetch(new Request("https://api.example.test/health"));
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type"), /application\/json/);
  assert.deepEqual(await response.json(), {
    status: "ok",
    service: "exarchivo-api",
    version: "0.1.0",
  });
});

test("non-GET health requests are rejected", async () => {
  const response = await worker.fetch(new Request("https://api.example.test/health", { method: "POST" }));
  assert.equal(response.status, 405);
  assert.deepEqual(await response.json(), { error: "method_not_allowed" });
});

test("unknown routes return 404", async () => {
  const response = await worker.fetch(new Request("https://api.example.test/unknown"));
  assert.equal(response.status, 404);
  assert.deepEqual(await response.json(), { error: "not_found" });
});
