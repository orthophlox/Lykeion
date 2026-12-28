// Disconnected, server-side adapter for immutable public-data preview objects.
// No HTTP route, Cloudflare account or Supabase connection is created here.
const MAX_BYTES = 25 * 1024 * 1024;
const SHA256 = /^[a-f0-9]{64}$/;

function validateEntry(entry) {
  const { key, size, sha256 } = entry ?? {};
  // Keys are relative to the dedicated preview bucket, not URLs or filesystem paths.
  if (typeof key !== "string" || key.length > 1024 ||
      !key.split("/").every((part) => /^[A-Za-z0-9_-]+[A-Za-z0-9_.-]*$/.test(part)) ||
      !/\.json(?:\.gz)?$/.test(key)) {
    throw new Error("Invalid public-data object key");
  }
  if (!Number.isSafeInteger(size) || size < 0 || size > MAX_BYTES) {
    throw new Error("Invalid preview object size");
  }
  if (typeof sha256 !== "string" || !SHA256.test(sha256)) {
    throw new Error("Invalid SHA-256 manifest digest");
  }
  return { key, size, sha256 };
}

function contentType(key) {
  // The existing browser code decompresses .json.gz itself.
  // Do not mark raw gzip files with Content-Encoding: gzip.
  return key.endsWith(".gz") ? "application/gzip" : "application/json";
}

async function checkedDigest(entry, bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.byteLength !== entry.size) {
    throw new Error("Preview object size mismatch");
  }
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const hex = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  if (hex !== entry.sha256) throw new Error("Preview object SHA-256 mismatch");
  return digest;
}

/**
 * Only trusted, future server-side code may invoke this adapter. An enabled
 * binding alone does not authorize an end user; no request handler uses it.
 * Uses a bounded single-object buffer, not a multipart/large-file uploader.
 */
export function createR2PreviewStorage(env = {}) {
  if (env.R2_PREVIEW_ENABLED !== "true") return null;
  const bucket = env.R2_PUBLIC_DATA_PREVIEW;
  if (typeof bucket?.put !== "function" || typeof bucket?.get !== "function") {
    throw new Error("R2 preview enabled without a valid bucket binding");
  }

  return Object.freeze({
    async put(manifestEntry, bytes) {
      const entry = validateEntry(manifestEntry);
      if (!(bytes instanceof Uint8Array) || bytes.byteLength !== entry.size) {
        throw new Error("Preview object size mismatch");
      }
      const snapshot = Uint8Array.from(bytes);
      const digest = await checkedDigest(entry, snapshot);
      const object = await bucket.put(entry.key, snapshot, {
        // Atomic create-only: do not overwrite even if two imports race.
        onlyIf: new Headers({ "If-None-Match": "*" }),
        sha256: digest,
        httpMetadata: { contentType: contentType(entry.key), cacheControl: "private, no-store" },
        customMetadata: { sha256: entry.sha256 },
      });
      if (!object) throw new Error("Preview object already exists");
      return { key: entry.key, size: entry.size, sha256: entry.sha256 };
    },

    async read(manifestEntry) {
      const entry = validateEntry(manifestEntry);
      const object = await bucket.get(entry.key);
      if (!object) return null;
      if (object.size !== entry.size ||
          object.customMetadata?.sha256 !== entry.sha256 ||
          object.httpMetadata?.contentType !== contentType(entry.key) ||
          object.httpMetadata?.contentEncoding) {
        throw new Error("Preview object metadata mismatch");
      }
      const bytes = new Uint8Array(await object.arrayBuffer());
      await checkedDigest(entry, bytes);
      return bytes;
    },
  });
}
