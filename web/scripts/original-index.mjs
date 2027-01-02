import { analyzeText } from "../src/reading-estimate.js";
import { existsSync, readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { fold, grams } from "../src/original-index.js";

export function originalIndex() {
  return {
    name: "original-index",
    apply: "build",
    generateBundle() {
      const base = new URL("../public/data/", import.meta.url);
      const slugs = [], reading = [], stats = Object.create(null);
      const postings = Object.create(null);
      for (const { slug } of JSON.parse(readFileSync(new URL("index.json", base), "utf8"))) {
        if (!/^[a-z0-9-]+$/.test(slug)) continue;
        const bibliography = new URL("reading/" + slug + ".json", base);
        if (existsSync(bibliography)) {
          const file = JSON.parse(readFileSync(bibliography, "utf8"));
          for (const t of file.translations ?? []) reading.push({ ...t, author: t.translator, work_slug: slug, kind: "translation" });
          for (const r of file.further ?? []) reading.push({ ...r, title: r.cite, grp: r.group, work_slug: slug, kind: "further" });
        }
        const path = new URL(slug + ".json", base);
        if (!existsSync(path)) continue;
        const id = slugs.push(slug) - 1;
        const rows = JSON.parse(readFileSync(path, "utf8")).passages;
        stats[slug] = analyzeText(rows);
        for (const { text } of rows) {
          for (const key of grams(fold(text))) {
            const ids = postings[key] ??= [];
            if (ids.at(-1) !== id) ids.push(id);
          }
        }
      }
      this.emitFile({ type: "asset", fileName: "search/reading-estimates.json", source: JSON.stringify(stats) });
      this.emitFile({ type: "asset", fileName: "search/reading.json", source: JSON.stringify(reading) });
      const source = gzipSync(JSON.stringify({ version: 1, slugs, postings }));
      this.emitFile({ type: "asset", fileName: "search/original-v1.gz", source });
    },
  };
}
