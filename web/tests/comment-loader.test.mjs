import { test } from "node:test";
import assert from "node:assert/strict";
import { createCommentLoader } from "../src/comment-loader.js";

function fixture() {
  const requests = [], painted = [], failures = [];
  const loader = createCommentLoader(
    () => new Promise((resolve, reject) => requests.push({ resolve, reject })),
    rows => painted.push(rows),
    error => failures.push(error.message));
  return { loader, requests, painted, failures };
}

test("an older result must not replace the new panel's comments", async () => {
  const { loader, requests, painted, failures } = fixture();
  const first = loader.load();
  loader.cancel();
  const second = loader.load();
  requests[1].resolve(["latest"]);
  await second;
  requests[0].resolve(["old"]);
  await first;
  assert.deepEqual(painted, [["latest"]]);
  assert.deepEqual(failures, []);
});

test("closing a panel invalidates pending success and errors", async () => {
  const { loader, requests, painted, failures } = fixture();
  const first = loader.load();
  loader.cancel();
  requests[0].resolve(["hidden"]);
  await first;
  const second = loader.load();
  loader.cancel();
  requests[1].reject(Error("old request failed"));
  await second;
  assert.deepEqual(painted, []);
  assert.deepEqual(failures, []);
});

test("an active error is displayed and a fresh retry can replace it", async () => {
  const { loader, requests, painted, failures } = fixture();
  const first = loader.load();
  requests[0].reject(Error("unavailable"));
  await first;
  const retry = loader.load();
  requests[1].resolve([]);
  await retry;
  assert.deepEqual(failures, ["unavailable"]);
  assert.deepEqual(painted, [[]]);
});

test("late errors cannot replace a newer request's success", async () => {
  const { loader, requests, painted, failures } = fixture();
  const first = loader.load();
  const second = loader.load();
  requests[1].resolve(["new"]);
  await second;
  requests[0].reject(Error("stale failure"));
  await first;
  assert.deepEqual(painted, [["new"]]);
  assert.deepEqual(failures, []);
});
