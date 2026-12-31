import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { concepts } from "../src/concepts.js";
import { candidates, fold, grams, matchRanges } from "../src/original-index.js";

const texts = new Map();
for (const item of concepts) {
  assert.ok(item.links.length >= 2);
  for (const { slug, ref, phrase } of item.links) {
    if (!texts.has(slug)) texts.set(slug, JSON.parse(readFileSync(new URL("../public/data/" + slug + ".json", import.meta.url))).passages);
    const line = texts.get(slug).find(p => p.ref === ref);
    assert.ok(line?.text.includes(phrase), slug + " " + ref + " " + phrase);
  }
}
const slugs = [...texts.keys()];
const works = slugs.map(slug => ({ slug }));
const postings = Object.create(null);
const originals = [...texts.values()].map(rows => rows.map(r => fold(r.text)));
originals.forEach((lines, id) => {
  for (const key of new Set(lines.flatMap(line => [...grams(line)]))) (postings[key] ??= []).push(id);
});
for (const query of ["ἀρετή", "ΑΡΕΤΗ", "ος", "φιλόσοφοι", "τῆς ψυχῆς", "Platonis ore", "memoria", "존재하지않는말"]) {
  const needle = fold(query);
  const matches = work => originals[slugs.indexOf(work.slug)].some(line => line.includes(needle));
  const subset = candidates(works, needle, { slugs, postings }, new Set());
  assert.deepEqual(subset.filter(matches), works.filter(matches));
  if (query === "Platonis ore") assert.ok(subset.length < works.length);
}
assert.deepEqual(candidates([...works, { slug: "new" }], "없는단어", { slugs, postings }, new Set([slugs[0]])),
  [works[0], { slug: "new" }]);

const hits = (text, query, original = true) =>
  matchRanges(text, query, original).map(([a, b]) => text.slice(a, b));
assert.deepEqual(hits("«Σοφὸς,  λόγος!»", "σοφος λογοσ"), ["Σοφὸς,  λόγος"]);
assert.deepEqual(hits("Ἀρετή ἀρετή".normalize("NFD"), "αρετη"), ["Ἀρετή", "ἀρετή"].map(s => s.normalize("NFD")));
assert.deepEqual(hits("🌿ἀλήθεια", "ἀλήθεια"), ["ἀλήθεια"]);
assert.deepEqual(hits("ἀρετή", "…"), []);
assert.deepEqual(hits("가치와 가치", "가치", false), ["가치", "가치"]);
assert.deepEqual(hits("A+B [a+b]", "a+b", false), ["A+B", "a+b"]);
assert.deepEqual(hits("<b>x</b>", "<b>", false), ["<b>"]);
