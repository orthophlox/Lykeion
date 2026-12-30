import { existsSync, readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { fold, grams } from "../src/original-index.js";

export function originalIndex() {
  return {
    name: "original-index",
    apply: "build",
    generateBundle() {
      const base = new URL("../public/data/", import.meta.url);
      const slugs = [];
      const postings = Object.create(null);
      for (const { slug } of JSON.parse(readFileSync(new URL("index.json", base), "utf8"))) {
        if (!/^[a-z0-9-]+$/.test(slug)) continue;
        const path = new URL(slug + ".json", base);
        if (!existsSync(path)) continue;
        const id = slugs.push(slug) - 1;
        for (const { text } of JSON.parse(readFileSync(path, "utf8")).passages) {
          for (const key of grams(fold(text))) {
            const ids = postings[key] ??= [];
            if (ids.at(-1) !== id) ids.push(id);
          }
        }
      }
      const source = gzipSync(JSON.stringify({ version: 1, slugs, postings }));
      this.emitFile({ type: "asset", fileName: "search/original-v1.gz", source });
    },
  };
}
