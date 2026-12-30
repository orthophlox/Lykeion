import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { gzipSync } from "node:zlib";
import test from "node:test";
import { FREE_LIMITS, inspectAssets } from "../scripts/check-static-assets.mjs";

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), "exarchivo-assets-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, "data"), { recursive: true });
  await mkdir(join(root, "assets"));
  await writeFile(join(root, "index.html"), "index");
  await writeFile(join(root, "data/index.json"), "[]");
  await writeFile(join(root, "assets/app.js"), "ok");
  return root;
}

async function add(root, name, contents) {
  const path = join(root, name);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, contents);
}

const works = [{ slug: "greek-one", lang: "grc" }, { slug: "latin-one", lang: "lat" }];

async function fullFixture(t) {
  const root = await fixture(t);
  await add(root, "data/index.json", JSON.stringify(works));
  const compressed = gzipSync("{}");
  for (const { slug, lang } of works) {
    await add(root, `data/${slug}.json`, '{"passages":[]}');
    await add(root, `data/lex/forms/${slug}.json.gz`, compressed);
    await add(root, `data/lex/context/${slug}.json.gz`, compressed);
    await add(root, `data/lex/conc/${lang}.json.gz`, compressed);
    await add(root, `data/lex/dict/${lang}/a.json.gz`, compressed);
    await add(root, `data/lex/${lang}/0.json.gz`, compressed);
  }
  return root;
}

test("valid static site and exact file/byte limits", async (t) => {
  assert.deepEqual(FREE_LIMITS, { maxFiles: 20_000, maxBytes: 25 * 1024 * 1024 });
  const root = await fixture(t);
  const result = await inspectAssets(root, { maxFiles: 3, maxBytes: 5 });
  assert.equal(result.count, 3);
  assert.equal(result.totalBytes, 9);
  assert.deepEqual(result.errors, []);
  assert.equal(result.largest[0].name, "index.html");
});

test("reject exceeding size/count and do not accept a lone sample shard", async (t) => {
  const root = await fixture(t);
  const result = await inspectAssets(root, { maxFiles: 2, maxBytes: 4, requireLexicon: true });
  assert.ok(result.errors.some((e) => e.includes("개별 파일 한도 초과")));
  assert.ok(result.errors.some((e) => e.includes("파일 개수 한도 초과")));
  assert.ok(result.errors.some((e) => e.includes("전체 작품 목록")));
  await add(root, "data/index.json", JSON.stringify(works));
  await add(root, "data/lex/forms/greek-one.json.gz", gzipSync("{}"));
  const partial = await inspectAssets(root, { requireLexicon: true });
  assert.ok(partial.errors.some((e) => e.includes("data/lex/forms/latin-one.json.gz")));
  assert.ok(partial.errors.some((e) => e.includes("data/lex/context/greek-one.json.gz")));
  assert.ok(partial.errors.some((e) => e.includes("data/lex/conc/lat.json.gz")));
});

test("complete two-language generation passes; every work and language must be present", async (t) => {
  const root = await fullFixture(t);
  assert.deepEqual((await inspectAssets(root, { requireLexicon: true })).errors, []);
  await rm(join(root, "data/latin-one.json"));
  await rm(join(root, "data/lex/context/latin-one.json.gz"));
  await add(root, "data/lex/forms/greek-one.json.gz", "");
  await rm(join(root, "data/lex/dict/lat/a.json.gz"));
  await rm(join(root, "data/lex/grc/0.json.gz"));
  const { errors } = await inspectAssets(root, { requireLexicon: true });
  for (const path of ["data/latin-one.json", "data/lex/context/latin-one.json.gz",
    "data/lex/forms/greek-one.json.gz", "data/lex/dict/lat/", "data/lex/grc/"]) {
    assert.ok(errors.some((e) => e.includes(path)), path);
  }
});

test("full check rejects malformed index, unsupported languages, duplicates and unsafe slugs", async (t) => {
  const root = await fixture(t);
  const invalidIndexes = [
    "{",
    "{}",
    "[]",
    JSON.stringify([{ slug: "../outside", lang: "grc" }]),
    JSON.stringify([{ slug: "future", lang: "unsupported" }]),
    JSON.stringify([works[0], works[0]]),
    JSON.stringify([null]),
    JSON.stringify([{ slug: "foo/bar", lang: "lat" }]),
  ];
  for (const index of invalidIndexes) {
    await add(root, "data/index.json", index);
    const { errors } = await inspectAssets(root, { requireLexicon: true });
    assert.ok(errors.some((e) => e.includes("전체 작품 목록")), index);
    assert.ok(!errors.some((e) => e.includes("../outside")));
  }
});

test("reject environment files and symlinks, detect missing required files", async (t) => {
  const root = await fixture(t);
  await writeFile(join(root, ".env.local"), "sample");
  await symlink(join(root, "index.html"), join(root, "linked.html"));
  await rm(join(root, "data/index.json"));
  const { errors } = await inspectAssets(root);
  for (const term of ["환경 변수 파일", "심볼릭 링크", "필수 파일 없음"]) {
    assert.ok(errors.some((e) => e.includes(term)), term);
  }
});
