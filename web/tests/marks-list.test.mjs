import { test } from "node:test";
import assert from "node:assert/strict";
import { loadMarkList } from "../src/marks-list.js";

const marks = [{ id: "p1", slug: "plato-crito", ref: "43a#1", memo: "정의" }];
const listMarks = async () => marks;
const unavailable = async () => { throw Error("catalog unavailable"); };

test("catalog titles are used when available, and missing titles use the stable slug", async () => {
  const result = await loadMarkList(listMarks, async () => [
    { slug: "plato-crito", title_ko: "크리톤" }, { slug: "unknown", title_ko: "" },
  ]);
  assert.equal(result.marks, marks);
  assert.equal(result.catalogUnavailable, false);
  assert.equal(result.workName("plato-crito"), "크리톤");
  assert.equal(result.workName("unknown"), "unknown");
  assert.equal(result.workName("missing"), "missing");
});

test("catalog failure preserves marks, identifiers and memos without changing them", async () => {
  const result = await loadMarkList(listMarks, unavailable);
  assert.equal(result.catalogUnavailable, true);
  assert.equal(result.workName(marks[0].slug), "plato-crito");
  assert.deepEqual(result.marks, [{ id: "p1", slug: "plato-crito", ref: "43a#1", memo: "정의" }]);
});

test("a failed bookmark read is never presented as an empty list", async () => {
  const failure = Error("bookmarks unavailable");
  await assert.rejects(loadMarkList(async () => { throw failure; }, async () => []), (error) => error === failure);
  await assert.rejects(loadMarkList(async () => { throw failure; }, unavailable), (error) => error === failure);
});
