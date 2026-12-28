import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { FREE_LIMITS, inspectAssets } from "../scripts/check-static-assets.mjs";

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), "lykeion-assets-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, "data"), { recursive: true });
  await mkdir(join(root, "assets"));
  await writeFile(join(root, "index.html"), "index");
  await writeFile(join(root, "data/index.json"), "[]");
  await writeFile(join(root, "assets/app.js"), "ok");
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
test("reject exceeding size/count and avoid silently omitting lexical files", async (t) => {
  const root = await fixture(t);
  const result = await inspectAssets(root, { maxFiles: 2, maxBytes: 4, requireLexicon: true });
  assert.ok(result.errors.some((e) => e.includes("개별 파일 한도 초과")));
  assert.ok(result.errors.some((e) => e.includes("파일 개수 한도 초과")));
  assert.ok(result.errors.some((e) => e.includes("사전·형태 분석 생성 파일 없음")));
  await mkdir(join(root, "data/lex"));
  await writeFile(join(root, "data/lex/sample.json.gz"), "sample");
  assert.deepEqual((await inspectAssets(root, { requireLexicon: true })).errors, []);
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
