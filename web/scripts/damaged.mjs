// 빌드할 때 손상된 원문의 목록(search/damaged.json)을 만든다.
import { existsSync, readFileSync } from "node:fs";
import { damageKinds } from "../src/damage.js";

export function damagedList(base = new URL("../public/data/", import.meta.url)) {
  const read = (path) => JSON.parse(readFileSync(new URL(path, base), "utf8"));
  const works = [];
  for (const { slug, lang } of read("index.json")) {
    if (!/^[a-z0-9-]+$/.test(slug) || !existsSync(new URL(slug + ".json", base))) continue;
    const drafts = existsSync(new URL(`drafts/${slug}.json`, base)) ? read(`drafts/${slug}.json`) : {};
    const rows = [];
    for (const { ref, text } of read(slug + ".json").passages) {
      const kinds = damageKinds(text, lang, drafts[ref]?.notes);
      if (kinds.length) rows.push([ref, kinds, text.length > 90 ? text.slice(0, 90) + "…" : text]);
    }
    if (rows.length) works.push({ slug, rows });
  }
  return works;
}

export function damagedIndex() {
  return {
    name: "damaged-index",
    apply: "build",
    generateBundle() {
      this.emitFile({ type: "asset", fileName: "search/damaged.json", source: JSON.stringify(damagedList()) });
    },
  };
}
