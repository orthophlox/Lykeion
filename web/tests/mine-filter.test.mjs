import test from "node:test";
import assert from "node:assert/strict";
import { filterMineLines } from "../src/mine-filter.js";
const rows = [
  { work_slug: "plato-crito", ref: "43a#1", body: "정의와 법", state: "waiting" },
  { work_slug: "plato-apologia", ref: "17a#1", body: "재판", state: "done" },
  { work_slug: "plato-crito", ref: "44a#1", body: null, state: "changed" },
];
const titles = new Map([["plato-crito", "크리톤"], ["plato-apologia", "변명"]]);
test("matches title, ref, body and multiple terms", () => {
  assert.deepEqual(filterMineLines(rows, titles, "크리톤 정의"), [rows[0]]);
  assert.deepEqual(filterMineLines(rows, titles, "４４ａ"), [rows[2]]);
});
test("combines status with query", () => {
  assert.deepEqual(filterMineLines(rows, titles, "크리톤", "changed"), [rows[2]]);
  assert.deepEqual(filterMineLines(rows, titles, "법", "done"), []);
});
test("handles blank query and null body", () => {
  assert.deepEqual(filterMineLines(rows, titles, " "), rows);
  assert.deepEqual(filterMineLines(rows, titles, "missing"), []);
});
