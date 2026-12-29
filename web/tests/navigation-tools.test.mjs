import { test } from "node:test";
import assert from "node:assert/strict";
import { readingReturnHash, rememberLoginReturn, takeLoginReturn } from "../src/auth-return.js";
import { fold, searchExcerpt } from "../src/search-excerpt.js";

function storage() {
  const records = new Map();
  return {
    getItem: (key) => records.get(key) ?? null,
    setItem: (key, value) => records.set(key, value),
    removeItem: (key) => records.delete(key),
  };
}

test("OAuth return stores and consumes a same-site hash exactly once", () => {
  const data = storage();
  const hash = "#/w/plato/at/17a%232";
  rememberLoginReturn(data, hash, 1000);
  assert.equal(takeLoginReturn(data, 1100), hash);
  assert.equal(takeLoginReturn(data, 1100), "");
  rememberLoginReturn(data, "https://elsewhere.test/#/w/plato", 1000);
  assert.equal(takeLoginReturn(data, 1100), "");
  rememberLoginReturn(data, hash, 1000);
  assert.equal(takeLoginReturn(data, 1000 + 31 * 60 * 1000), "");
});

test("login returns to an exact visible passage in the current reading mode", () => {
  const list = {
    dataset: { slug: "plato" },
    querySelectorAll: () => [{
      dataset: { ref: "17a#1", anchorRef: "17a#2" },
      getBoundingClientRect: () => ({ top: 100, bottom: 130 }),
      classList: { contains: () => true },
    }],
  };
  assert.equal(readingReturnHash("#/read/plato", list, 800), "#/read/plato/at/17a%232");
  assert.equal(readingReturnHash("#/w/plato/1", list, 800), "#/w/plato/at/17a%232");
  assert.equal(readingReturnHash("#/search/plato", list, 800), "#/search/plato");
});

test("search excerpts keep accents and case when highlighting folded matches", () => {
  assert.equal(fold("Λόγος,"), "λογοσ");
  assert.deepEqual(searchExcerpt("Ὁ λόγος· μένει", "ΛΟΓΟΣ", "original"), {
    before: "Ὁ ", match: "λόγος", after: "· μένει",
  });
  assert.equal(searchExcerpt("한글 번역입니다.", "번역", "body").match, "번역");
  assert.equal(searchExcerpt("🙂".repeat(90) + "λόγος", "λογος", "original").before.startsWith("…🙂"), true);
});
