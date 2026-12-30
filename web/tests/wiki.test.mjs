import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { initialPages } from "../src/concepts.js";
import { threads, contributors, links, referenceIndex, sections, replaceSection, address, findPage } from "../src/wiki-format.js";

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

const replies = threads([{ id: 5, parent_id: 1 }, { id: 4, parent_id: 1 }, { id: 3, report: true },
  { id: 2, closed: true }, { id: 1 }]);
assert.deepEqual(replies.map(t => [t.root.id, ...t.replies.map(r => r.id)]), [[1, 4, 5]]);
assert.equal(threads([{ id: 2, parent_id: 1 }])[0].root.id, 2);
assert.deepEqual(contributors([{ version: 1 }, { version: 2, author_id: "a", reviewed_at: "2026-01-01" },
  { version: 3, author_id: "b" }, { version: 4, author_id: "a" }]).map(p => [p.edits, p.reviewed, p.latest]),
  [[2, 1, 4], [1, 0, 3]]);
