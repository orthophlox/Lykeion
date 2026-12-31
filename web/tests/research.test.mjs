import assert from "node:assert/strict";
import { frequencies, morphology, quality, comparePassages } from "../src/research-utils.js";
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
assert.equal(comparePassages("test", rows, { ...file, format: "lykeion-passage-export" }).changes.length, 0);
assert.equal(comparePassages("test", rows, file).changes.length, 0);
file.passages[1].translation = "바뀜";
assert.equal(comparePassages("test", rows, file).changes[0].current.ref, "2");
assert.throws(() => comparePassages("other", rows, file));
const xml = structuredTei(work, rows);
assert.match(xml, /n="1&quot;2"/);
assert.match(xml, /&amp; &lt;a&gt;/);
assert.doesNotMatch(xml, /<a>/);

const subset = { ...file, passages: [
  { ...file.passages[0], original: "ἔπος", translation_status: "reviewed" },
  { ...file.passages[2], ref: "old" },
] };
const compared = comparePassages("test", rows, subset);
assert.equal(compared.matched, 1);
assert.deepEqual(compared.changes[0].fields, ["original", "translation_status"]);
assert.deepEqual(compared.currentOnly.map(p => p.ref), ["2", "3"]);
assert.deepEqual(compared.fileOnly.map(p => p.ref), ["old"]);
assert.throws(() => comparePassages("test", rows, { ...file, passages: [...file.passages, file.passages[0]] }), /duplicate_ref/);
assert.throws(() => comparePassages("test", rows, { ...file, version: 2 }), /invalid_export/);

import { academicCitation } from "../src/academic.js";
import { usageCounts } from "../src/term-results.js";
const corpus = { rows: [["plato-a", "1"]], counts: { "plato-a": 110, "plato-b": 9, "augustinus-c": 4 } };
const catalog = Object.keys(corpus.counts).map(slug => ({ slug, author_ko: slug.split("-")[0] }));
assert.deepEqual(usageCounts(corpus, catalog, "author"), [["plato",119],["augustinus",4]]);
assert.deepEqual(usageCounts(corpus, catalog, "period"), [["고전기",119],["고대 후기",4]]);
for (const style of ["APA", "Chicago", "MLA", "BibTeX"]) {
  const result = academicCitation({ slug: "test", title: "Book", author: "Plato" },
    "1a#2", style, "https://example.org/", new Date("2026-01-01"));
  assert.ok(result.includes("Plato") && result.includes("#/w/test/at/1a%232") && result.includes("2026"));
}

import { consistency } from "../src/research-utils.js";
assert.deepEqual(consistency([...rows, { text: "ΛΟΓΟΣ" }, { text: "λόγος", rev: { body: "이성" } }],
  "λογος", "말,성, 이성").map(([label, hits]) => [label, hits.length]), [["말", 2], ["미번역", 1], ["이성", 1]]);
