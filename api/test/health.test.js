import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

const request = (path, method = "GET") =>
  worker.fetch(new Request(`https://api.example.test${path}`, { method }));

test("GET /health returns a service health response", async () => {
  const response = await request("/health");
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-type"), "application/json; charset=utf-8");
  const body = await response.json();
  assert.equal(body.status, "ok");
  assert.equal(body.service, "exarchivo-api");
  assert.equal(body.version, "0.1.0");
});

test("unknown paths return JSON 404", async () => {
  const response = await request("/unknown");
  assert.equal(response.status, 404);
  assert.deepEqual(await response.json(), { error: "not_found" });
});

test("non-GET requests to /health return JSON 405", async () => {
  const response = await request("/health", "POST");
  assert.equal(response.status, 405);
  assert.deepEqual(await response.json(), { error: "method_not_allowed" });
});
