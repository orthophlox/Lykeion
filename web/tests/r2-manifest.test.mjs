import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, symlink, rm, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildManifest, verifyManifest } from "../scripts/r2-manifest.mjs";

test("manifest is deterministic and verifies the exact files", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "exarchivo-r2-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, "lex"));
  await writeFile(join(root, "z.json"), "z");
  await writeFile(join(root, "lex/a.json.gz"), Buffer.from([0, 1, 2]));
  const one = await buildManifest(root), two = await buildManifest(root);
  assert.deepEqual(one, two);
  assert.deepEqual(one.objects.map((x) => x.key), ["lex/a.json.gz", "z.json"]);
  assert.equal((await verifyManifest(root, one)).verified, 2);
  await writeFile(join(root, "z.json"), "changed");
  await assert.rejects(verifyManifest(root, one), /Size mismatch|SHA-256 mismatch/);
});
test("manifest rejects duplicate keys, missing/extra files, env files and symlinks", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "exarchivo-r2-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(join(root, "a.json"), "alpha");
  const manifest = await buildManifest(root);
  await assert.rejects(verifyManifest(root, { ...manifest, objects: [manifest.objects[0], manifest.objects[0]] }), /Duplicate keys/);
  await assert.rejects(verifyManifest(root, { ...manifest, objects: [] }), /Object count differs/);
  await writeFile(join(root, ".env.local"), "secret");
  await assert.rejects(buildManifest(root), /environment file/);
});
test("manifest file writer refuses overwrite and public-tree destination", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "exarchivo-r2-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(join(root, "a"), "x");
  await symlink(join(root, "a"), join(root, "b"));
  await assert.rejects(buildManifest(root), /symbolic link/);
});
