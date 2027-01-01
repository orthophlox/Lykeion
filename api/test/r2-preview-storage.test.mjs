import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createR2PreviewStorage } from "../src/r2-preview-storage.js";
import { buildManifest } from "../../web/scripts/r2-manifest.mjs";
import worker from "../src/index.js";

// In-memory test double for the small Workers binding surface used here.
// No network, real R2 credentials or actual user/public archive files.
function fakeBucket() {
  const objects = new Map();
  let calls = 0;
  return {
    objects,
    get calls() { return calls; },
    async put(key, bytes, options) {
      calls++;
      assert.equal(options.onlyIf.get("If-None-Match"), "*");
      assert.equal(Buffer.from(options.sha256).toString("hex"), createHash("sha256").update(bytes).digest("hex"));
      if (objects.has(key)) return null;
      const data = Uint8Array.from(bytes);
      const object = {
        size: data.length,
        httpMetadata: options.httpMetadata,
        customMetadata: options.customMetadata,
        data,
        async arrayBuffer() { return this.data.slice().buffer; },
      };
      objects.set(key, object);
      return object;
    },
    async get(key) {
      calls++;
      return objects.get(key) ?? null;
    },
  };
}

const enabled = (bucket) => createR2PreviewStorage({
  R2_PREVIEW_ENABLED: "true", R2_PUBLIC_DATA_PREVIEW: bucket,
});
const fixture = Uint8Array.from(Buffer.from('{"fixture":true}'));
const entry = { key: "fixture.json", size: fixture.length, sha256: createHash("sha256").update(fixture).digest("hex") };

test("default and invalid opt-in remain disconnected; explicit enable needs binding", () => {
  const bucket = fakeBucket();
  assert.equal(createR2PreviewStorage(), null);
  assert.equal(createR2PreviewStorage({ R2_PUBLIC_DATA_PREVIEW: bucket }), null);
  for (const flag of [false, true, "false", "TRUE", "1", " true "]) {
    assert.equal(createR2PreviewStorage({ R2_PREVIEW_ENABLED: flag, R2_PUBLIC_DATA_PREVIEW: bucket }), null);
  }
  assert.throws(() => enabled({}), /valid bucket binding/);
  assert.equal(bucket.calls, 0);
});

test("manifest fixture JSON and gzip round-trip without content encoding, overwrite or extra operations", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "exarchivo-preview-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const gzip = Uint8Array.from(gzipSync(fixture));
  await mkdir(join(root, "lex"));
  await writeFile(join(root, "fixture.json"), fixture);
  await writeFile(join(root, "lex", "fixture.json.gz"), gzip);
  const manifest = await buildManifest(root);
  const bucket = fakeBucket(), storage = enabled(bucket);

  for (const item of manifest.objects) {
    const bytes = item.key.endsWith(".gz") ? gzip : fixture;
    assert.equal(await storage.read(item), null);
    assert.deepEqual(await storage.put(item, bytes), item);
    assert.deepEqual(await storage.read(item), bytes);
    await assert.rejects(storage.put(item, bytes), /already exists/);
    assert.deepEqual(await storage.read(item), bytes);
    const metadata = bucket.objects.get(item.key).httpMetadata;
    assert.equal(metadata.contentType, item.key.endsWith(".gz") ? "application/gzip" : "application/json");
    assert.equal(metadata.contentEncoding, undefined);
    assert.equal(metadata.cacheControl, "private, no-store");
  }
  assert.deepEqual([...bucket.objects.keys()], manifest.objects.map(({ key }) => key));
  assert.equal(storage.delete, undefined);
  assert.equal(storage.list, undefined);
});

test("rejects unsafe keys and manifest or input mismatch before bucket access", async () => {
  const bucket = fakeBucket(), storage = enabled(bucket);
  for (const key of ["", "/fixture.json", "../fixture.json", "lex/../fixture.json",
    "lex//fixture.json", "lex\\fixture.json", "%2e%2e/fixture.json", ".env.json",
    "https://example.test/fixture.json", "fixture.pdf", "a".repeat(1024) + ".json"]) {
    await assert.rejects(storage.put({ ...entry, key }, fixture), /Invalid public-data object key/);
    await assert.rejects(storage.read({ ...entry, key }), /Invalid public-data object key/);
  }
  for (const size of [-1, 1.5, 25 * 1024 * 1024 + 1]) {
    await assert.rejects(storage.put({ ...entry, size }, fixture), /Invalid preview object size/);
  }
  await assert.rejects(storage.put({ ...entry, sha256: "bad" }, fixture), /Invalid SHA-256/);
  await assert.rejects(storage.put({ ...entry, size: fixture.length + 1 }, fixture), /size mismatch/);
  await assert.rejects(storage.put({ ...entry, sha256: "0".repeat(64) }, fixture), /SHA-256 mismatch/);
  assert.equal(bucket.calls, 0);
});

test("download refuses changed metadata, length or content", async () => {
  const bucket = fakeBucket(), storage = enabled(bucket);
  await storage.put(entry, fixture);
  const object = bucket.objects.get(entry.key);
  object.httpMetadata.contentEncoding = "gzip";
  await assert.rejects(storage.read(entry), /metadata mismatch/);
  delete object.httpMetadata.contentEncoding;
  object.customMetadata.sha256 = "0".repeat(64);
  await assert.rejects(storage.read(entry), /metadata mismatch/);
  object.customMetadata.sha256 = entry.sha256;
  object.size++;
  await assert.rejects(storage.read(entry), /metadata mismatch/);
  object.size--;
  object.data = fixture.slice(0, -1);
  await assert.rejects(storage.read(entry), /size mismatch/);
  object.data = fixture.slice();
  object.data[0] ^= 1;
  await assert.rejects(storage.read(entry), /SHA-256 mismatch/);
});

test("HTTP Worker remains disconnected even if an R2 binding is passed", async () => {
  const bucket = fakeBucket();
  const env = { R2_PREVIEW_ENABLED: "true", R2_PUBLIC_DATA_PREVIEW: bucket };
  assert.equal((await worker.fetch(new Request("https://preview.example.test/health"), env)).status, 200);
  for (const method of ["GET", "PUT", "POST", "DELETE"]) {
    assert.equal((await worker.fetch(new Request("https://preview.example.test/data/fixture.json", { method }), env)).status, 404);
  }
  assert.equal(bucket.calls, 0);
});
