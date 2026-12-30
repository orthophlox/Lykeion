import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { initialPages } from "../src/concepts.js";
import { links, referenceIndex } from "../src/wiki-format.js";

const schema = readFileSync(new URL("../../supabase/schema.sql", import.meta.url), "utf8");
assert.deepEqual(JSON.parse(schema.split("$wiki$")[1]), initialPages.map(({ slug, name, terms, body }) => ({ slug, name, terms, body })));
assert.equal(initialPages.length, 9);
assert.equal(referenceIndex(initialPages).size, 22);
assert.deepEqual(links("[[soul|영혼]] [[원전:plato-meno:70a#1|메논]]"), [
  { target: "soul", label: "영혼" }, { slug: "plato-meno", ref: "70a#1", label: "메논" },
]);
