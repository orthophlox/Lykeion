import assert from "node:assert/strict";
import { test } from "node:test";
import { analyzeText, estimate } from "../src/reading-estimate.js";

test("Greek and Latin punctuation, partial sentences and non-letter rows", () => {
  assert.deepEqual(analyzeText([{text:"Τί ἐστιν;"},{text:"Quid est... Et"}]), { words:5, sentences:3, long:0 });
  assert.equal(analyzeText([{text:"— 32"}]), null);
  assert.equal(estimate(null), null);
});
test("speed changes time only, and thresholds are inclusive", () => {
  const sample = { words: 3000, sentences: 120, long:450 };
  assert.equal(estimate(sample).duration, "1시간");
  assert.equal(estimate(sample, 100).duration, "30분");
  assert.equal(estimate(sample).level, "어려움");
  assert.equal(estimate({...sample, long:0}).level, "보통");
  assert.equal(estimate({words:10, sentences:1,long:0}).duration, "1분");
});
