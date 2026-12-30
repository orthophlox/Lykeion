import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { initialPages } from "../src/concepts.js";
import { links, referenceIndex, sections, replaceSection, address, findPage } from "../src/wiki-format.js";

const schema = readFileSync(new URL("../../supabase/schema.sql", import.meta.url), "utf8");
assert.deepEqual(JSON.parse(schema.split("$wiki$")[1]), initialPages.map(({ slug, name, terms, body }) => ({ slug, name, terms, body })));
assert.equal(initialPages.length, 9);
assert.equal(referenceIndex(initialPages).size, 22);
assert.deepEqual(links("[[soul|영혼]] [[원전:plato-meno:70a#1|메논]]"), [
  { target: "soul", label: "영혼" }, { slug: "plato-meno", ref: "70a#1", label: "메논" },
]);

const moved = { slug: "soul", aliases: ["mind", "psyche"] };
assert.equal(address(findPage([moved], "mind")), "#/concepts/psyche");
const original = "영혼\n\n  \n영혼\n";
const parts = sections(original);
assert.equal(parts.length, 2);
assert.equal(replaceSection(original, parts[1], "ψυχή"), "영혼\n\n  \nψυχή\n");
assert.throws(() => replaceSection("새 본문", parts[1], "수정"), /conflict/);
