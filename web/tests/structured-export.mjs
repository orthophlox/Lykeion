import assert from "node:assert/strict";
import { structuredCsv, structuredJson, structuredPassages } from "../src/structured-export.js";

const work = {
  slug: "sample-work",
  title_ko: '작품, "시험"',
  title: "Δοκιμή",
  author_ko: "저자",
  author: "Auctor",
  lang: "grc",
  urn: "urn:sample",
  source_url: "https://example.org/source",
  license: "CC BY-SA 4.0",
};
const rows = [
  {
    ref: "1#1", seq: 1, speaker: "", text: "λόγος",
    rev: { body: '번역, "인용"\n둘째 줄', is_ai: false, reviewed_at: "2026-12-28T00:00:00Z" },
  },
  {
    ref: "1#2", seq: 2, speaker: "SOCRATES", text: "ἔστι",
    rev: { body: "AI 초벌", is_ai: true, reviewed_at: null },
  },
  { ref: "1#3", seq: 3, speaker: "", text: "ἀγαθόν", rev: null },
  { ref: "1#4", seq: 4, speaker: "", text: "δίκαιον", rev: { body: "사람이 쓴 번역", is_ai: false, reviewed_at: null } },
  { ref: "1#5", seq: 5, speaker: "", text: "formula", rev: { body: "=HYPERLINK(\"https://example.org\")", is_ai: false, reviewed_at: null } },
];

const passages = structuredPassages(rows);
assert.deepEqual(passages.map((row) => row.translation_status), ["reviewed", "ai_draft", "untranslated", "unreviewed", "unreviewed"]);
assert.equal(passages[0].original, "λόγος");
assert.equal(passages[1].speaker, "SOCRATES");

const json = JSON.parse(structuredJson(work, rows));
assert.equal(json.format, "exarchivo-passage-export");
assert.equal(json.version, 1);
assert.equal(json.work.slug, work.slug);
assert.equal(json.passages.length, 5);
assert.equal(json.passages[0].translation, '번역, "인용"\n둘째 줄');

const csv = structuredCsv(work, rows);
assert.ok(csv.startsWith('"work_slug","work_title_ko","work_title","author_ko","author","lang","urn","source_url","license"'));
assert.ok(csv.includes('"작품, ""시험"""'), "CSV must escape quotes and commas");
assert.ok(csv.includes('"번역, ""인용""\n둘째 줄"'), "CSV must quote multiline translations");
assert.ok(csv.includes('"ai_draft"'));
assert.ok(csv.includes('"\'=HYPERLINK(""https://example.org"")"'), "CSV must neutralize spreadsheet formulas");
console.log("STRUCTURED EXPORT TESTS PASSED");
