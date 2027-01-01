import assert from "node:assert/strict";
import { test } from "node:test";
import { readReadingFile, resolveResources } from "../src/resource-list.js";
import { resourceBibtex, resourceRis } from "../src/resource-export.js";

const published = {
  translations: [{ title: "공개 번역", translator: "시험 옮긴이", isbn: "123" }],
  further: [{ cite: "공개 참고문헌", group: "주석서", note: "메모" }],
};
const stored = [{ id: 1, title: "사용자 서지", kind: "translation" }];
const failure = async () => { throw Error("unavailable"); };
const json = value => new Response(JSON.stringify(value), { headers: { "content-type": "application/json" } });

test("authoritative database results are shown without requesting the static file", async () => {
  let fileReads = 0;
  const result = await resolveResources(async () => stored, async () => { fileReads++; return published; });
  assert.equal(fileReads, 0);
  assert.deepEqual(result, { rows: stored, source: "database", databaseFailed: false, fileFailed: false });
});

test("an empty database and read-only preview preserve the published bibliography format", async () => {
  for (const reader of [async () => [], null]) {
    const result = await resolveResources(reader, async () => published);
    assert.equal(result.source, "file");
    assert.equal(result.databaseFailed, false);
    assert.equal(result.fileFailed, false);
    assert.deepEqual(result.rows.map(r => [r.kind, r.title, r.author ?? r.grp]), [
      ["translation", "공개 번역", "시험 옮긴이"], ["further", "공개 참고문헌", "주석서"],
    ]);
    assert.equal(published.translations[0].kind, undefined);
  }
});

test("database failure preserves the public bibliography and marks it incomplete", async () => {
  const result = await resolveResources(failure, async () => published);
  assert.equal(result.databaseFailed, true);
  assert.equal(result.fileFailed, false);
  assert.equal(result.rows.length, 2);
  assert.equal(result.source, "file");
});

test("errors are distinguishable from a genuinely empty optional bibliography", async () => {
  assert.deepEqual(await resolveResources(async () => [], async () => null),
    { rows: [], source: "file", databaseFailed: false, fileFailed: false });
  assert.deepEqual(await resolveResources(async () => [], failure),
    { rows: [], source: "none", databaseFailed: false, fileFailed: true });
  assert.deepEqual(await resolveResources(failure, failure),
    { rows: [], source: "none", databaseFailed: true, fileFailed: true });
  assert.deepEqual(await resolveResources(failure, async () => null),
    { rows: [], source: "file", databaseFailed: true, fileFailed: false });
});

test("404 is optional absence, but HTTP, non-JSON and malformed data failures remain errors", async () => {
  assert.equal(await readReadingFile("optional", async () => new Response("", { status: 404 })), null);
  await assert.rejects(() => readReadingFile("http", async () => new Response("unavailable", { status: 503 })));
  await assert.rejects(() => readReadingFile("non-json", async () => new Response("<html>error</html>", { headers: { "content-type": "text/html" } })));
  await assert.rejects(() => readReadingFile("malformed", async () => json({ translations: [] })));
  await assert.rejects(() => readReadingFile("broken-json", async () => new Response("{", { headers: { "content-type": "application/json" } })));
  assert.deepEqual(await readReadingFile("good", async () => json(published)), published);
});

test("a retry re-reads the file rather than caching a transient failure as an empty list", async () => {
  let reads = 0;
  const request = async () => ++reads === 1 ? new Response("", { status: 500 }) : json(published);
  const load = () => resolveResources(null, () => readReadingFile("file", request));
  assert.equal((await load()).fileFailed, true);
  const result = await load();
  assert.equal(result.fileFailed, false);
  assert.equal(result.rows.length, 2);
  assert.equal(reads, 2);
});

test("reference export preserves translators and handles unstructured or multiline records", () => {
  const translation = {
    kind: "translation", title: "니코마코스 윤리학 & {Notes}", author: "홍길동", year: "2024",
    isbn: "123", note: "메모\r\nTY  - FAKETYPE",
  };
  const other = { kind: "further", title: "Étude sur le λόγος", url: "https://example.org/work" };
  const ris = resourceRis([translation, other]);
  assert.match(ris, /^TY  - BOOK\r\nTI  - 니코마코스 윤리학 & \{Notes\}\r\nA4  - 홍길동/m);
  assert.match(ris, /N1  - 메모 TY  - FAKETYPE\r\nER  - \r\n\r\nTY  - GEN/);
  assert.match(ris, /UR  - https:\/\/example\.org\/work/);
  assert.equal(ris.match(/^TY  - /gm).length, 2);

  const bib = resourceBibtex([other, translation]);
  assert.match(bib, /title = \{니코마코스 윤리학 \\& \\\{Notes\\\}\}/);
  assert.match(bib, /translator = \{홍길동\}/);
  assert.match(bib, /@misc\{exarchivo-ref-[a-f0-9]+,\n  title = \{Étude sur le λόγος\}/);
  const singleKey = resourceBibtex([translation]).match(/^@book\{([^,]+),/)[1];
  assert.ok(bib.includes(`@book{${singleKey},`));
  assert.ok(resourceBibtex([translation, translation]).includes(`@book{${singleKey}-2,`));
});
