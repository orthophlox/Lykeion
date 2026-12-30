import assert from "node:assert/strict";
import { frequencies, morphology, quality, parallel } from "../src/research-utils.js";
import { structuredTei, structuredJson } from "../src/structured-export.js";

const rows = [
  { ref: '1"2', text: "Λόγος 12", rev: { body: "말" } },
  { ref: "2", text: "λόγος & <a>", rev: { body: "말" } },
  { ref: "3", text: "ἔπος" },
];
const work = { slug: "test", lang: "grc", title: "<&>" };
assert.deepEqual(frequencies(rows)[0], ["λόγος", 2]);
assert.deepEqual(morphology({ est: [{ lemma: "sum", parse: "pres ind" }] }, "PRES ind"), [["est", "sum · pres ind"]]);
assert.deepEqual(quality(rows, [{ term: "λόγος", korean: "이성" }]).map(r => r.warnings),
  [["숫자 확인", "λόγος → 이성"], ["앞줄과 동일", "λόγος → 이성"], ["미번역"]]);
const file = JSON.parse(structuredJson(work, rows));
assert.equal(parallel("test", rows, { ...file, format: "lykeion-passage-export" }).length, 0);
assert.equal(parallel("test", rows, file).length, 0);
file.passages[1].translation = "바뀜";
assert.equal(parallel("test", rows, file)[0].row.ref, "2");
assert.throws(() => parallel("other", rows, file));
const xml = structuredTei(work, rows);
assert.match(xml, /n="1&quot;2"/);
assert.match(xml, /&amp; &lt;a&gt;/);
assert.doesNotMatch(xml, /<a>/);
