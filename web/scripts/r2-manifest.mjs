// Deterministic SHA-256 manifest for public static data. This script never uploads or deletes objects.
import { createHash } from "node:crypto";
import { readFile, readdir, stat, writeFile, mkdir } from "node:fs/promises";
import { resolve, relative, dirname, sep } from "node:path";
import { fileURLToPath } from "node:url";

export async function buildManifest(root) {
  const base = resolve(root);
  const objects = [];
  async function walk(dir) {
    const entries = await readdir(dir, { withFileTypes: true });
    entries.sort((a, b) => a.name.localeCompare(b.name, "en"));
    for (const entry of entries) {
      const absolute = resolve(dir, entry.name);
      const key = relative(base, absolute).split(sep).join("/");
      if (key.split("/").some((part) => part.startsWith(".env"))) throw new Error(`Refusing environment file: ${key}`);
      if (entry.isSymbolicLink()) throw new Error(`Refusing symbolic link: ${key}`);
      if (entry.isDirectory()) {
        await walk(absolute);
      } else if (entry.isFile()) {
        const bytes = await readFile(absolute);
        objects.push({ key, size: bytes.byteLength, sha256: createHash("sha256").update(bytes).digest("hex") });
      } else {
        throw new Error(`Refusing non-regular file: ${key}`);
      }
    }
  }
  await walk(base);
  return { format: "lykeion-r2-manifest", version: 1, objects };
}

export async function verifyManifest(root, manifest) {
  if (manifest?.format !== "lykeion-r2-manifest" || manifest?.version !== 1 || !Array.isArray(manifest.objects)) {
    throw new Error("Unsupported or malformed R2 manifest");
  }
  const actual = await buildManifest(root);
  const expected = manifest.objects;
  const keys = expected.map((row) => row.key);
  if (new Set(keys).size !== keys.length) throw new Error("Duplicate keys in R2 manifest");
  const normalize = (rows) => [...rows].sort((a, b) => a.key.localeCompare(b.key, "en"));
  const a = normalize(actual.objects), e = normalize(expected);
  if (a.length !== e.length) throw new Error(`Object count differs: expected ${e.length}, found ${a.length}`);
  for (let i = 0; i < a.length; i++) {
    if (!e[i] || a[i].key !== e[i].key) throw new Error(`Object key differs at position ${i + 1}`);
    if (a[i].size !== e[i].size) throw new Error(`Size mismatch: ${a[i].key}`);
    if (a[i].sha256 !== e[i].sha256) throw new Error(`SHA-256 mismatch: ${a[i].key}`);
  }
  return { verified: a.length };
}

async function main(args) {
  const [command, rootArg, manifestArg] = args;
  if (!["write", "verify"].includes(command) || !rootArg || !manifestArg || args.length !== 3) {
    throw new Error("Usage: node scripts/r2-manifest.mjs <write|verify> <public-data-dir> <manifest-file>");
  }
  const root = resolve(rootArg), target = resolve(manifestArg);
  const inside = relative(root, target);
  if (inside === "" || (!inside.startsWith(".."+sep) && inside !== ".." && !inside.startsWith(sep))) {
    throw new Error("Manifest file must be outside the public data directory");
  }
  if (command === "write") {
    const manifest = await buildManifest(root);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, JSON.stringify(manifest, null, 2) + "\n", { flag: "wx" });
    console.log(`Wrote ${manifest.objects.length} object hashes to ${target}`);
  } else {
    const manifest = JSON.parse(await readFile(target, "utf8"));
    const result = await verifyManifest(root, manifest);
    console.log(`Verified ${result.verified} objects`);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch((error) => { console.error(error.message); process.exitCode = 1; });
}
