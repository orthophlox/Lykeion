import { test } from "node:test";
import assert from "node:assert/strict";
import { findRow, normalizeReference, selectPassageRange } from "../src/references.js";

const rows = (...refs) => refs.map((ref, i) => ({ ref, seq: i + 1 }));
const at = (data, query) => findRow(data, query)?.ref ?? null;
const stephanus = rows("17a#1", "17a#2", "17a#2+1", "17c#1", "18a#1");
const bekker = rows("1094a1#1", "1094a5#1", "1094a5#2", "1094b10#1");

test("exact references preserve sentence and split identifiers", () => {
  for (const ref of ["17a#1", "17a#2", "17a#2+1"]) assert.equal(at(stephanus, ref), ref);
  assert.equal(at(bekker, "1094a5#2"), "1094a5#2");
});

test("invalid specific references never jump to an unrelated sentence", () => {
  for (const query of ["17a#99", "17a#2+99", "17a#0", "17b#1", "17a#oops", "17a+99", "17aBAD", "1094a3#1"]) {
    assert.equal(at(stephanus, query), null, query);
  }
  assert.equal(at(bekker, "1094a3#1"), null);
  assert.equal(at(bekker, "1094a5#99"), null);
});

test("edition sections retain intentional broad passage lookup", () => {
  assert.equal(at(stephanus, "17"), "17a#1");
  assert.equal(at(stephanus, "17a"), "17a#1");
  assert.equal(at(stephanus, "17b"), "17a#2+1");
  assert.equal(at(bekker, "1094a"), "1094a1#1");
  assert.equal(at(bekker, "1094a3"), "1094a1#1");
  assert.equal(at(bekker, "1094a5"), "1094a5#1");
  assert.equal(at(stephanus, "16e"), null);
  assert.equal(at(stephanus, "19a"), null);
});

test("copy-pasted width, case, dot and middle-dot variations resolve exact IDs", () => {
  assert.equal(normalizeReference(" １７Ａ·２＋１ "), "17a#2+1");
  assert.equal(normalizeReference("1094A5.2"), "1094a5#2");
  assert.equal(normalizeReference("1.33·2"), "1.33#2");
  assert.equal(at(stephanus, "１７Ａ·２＋１"), "17a#2+1");
  assert.equal(at(stephanus, "17A.2"), "17a#2");
  assert.equal(at(stephanus, "17A.99"), null);
});

test("numbered books retain shortened line and hierarchical lookups", () => {
  const book = rows("1.33#1", "1.33#2", "1.34.1", "2.33#1");
  assert.equal(at(book, "33"), "1.33#1");
  assert.equal(at(book, "33#2"), "1.33#2");
  assert.equal(at(book, "1.33·2"), "1.33#2");
  assert.equal(at(book, "1.34"), "1.34.1");
  assert.equal(at(book, "33#3"), null);
  assert.equal(at(book, "2.33#2"), null);
});

test("empty works and empty inputs are safe", () => {
  assert.equal(at([], "17a"), null);
  assert.equal(at(stephanus, ""), null);
  assert.equal(at(stephanus, "  "), null);
});

test("passage ranges include complete ending sections and exact sentence boundaries", () => {
  assert.deepEqual(selectPassageRange(stephanus, "17a", "17a"), stephanus.slice(0, 3));
  assert.deepEqual(selectPassageRange(stephanus, "17A·2", "17a#2"), stephanus.slice(1, 2));
  assert.deepEqual(selectPassageRange(bekker, "1094a", "1094a"), bekker.slice(0, 3));
  const numbered = rows("1.1", "1.2", "2.1");
  assert.deepEqual(selectPassageRange(numbered, "1", "1"), numbered.slice(0, 2));
  assert.throws(() => selectPassageRange(stephanus, "18a", "17a"), /끝 번호/);
  assert.throws(() => selectPassageRange(stephanus, "17a", "17a#99"), /시작과 끝/);
});
