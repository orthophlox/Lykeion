import { db } from "./data.js";
import { initialPages } from "./concepts.js";

export async function wikiRows(table, slug) {
  const rows = [];
  for (let offset = 0; ; offset += 200) {
    const fields = ["wiki_dictionary", "wiki_following"].includes(table) ? "*" :
      "*,writer:profiles!" + table + "_author_id_fkey(display_name)";
    let q = db.from(table).select(fields);
    if (table === "wiki_notes") q = q.eq("report", !slug);
    if (slug) q = q.eq("slug", slug);
    const key = ["wiki_dictionary", "wiki_following"].includes(table) ? "slug" : table === "wiki_versions" ? "version" : "id";
    const { data, error } = await q.order(key, { ascending: key === "slug" }).range(offset, offset + 199)
      .abortSignal(AbortSignal.timeout(20000));
    if (error || !Array.isArray(data)) throw new Error(error?.message ?? "자료를 읽지 못했습니다.");
    rows.push(...data);
    if (data.length < 200) return rows;
  }
}

export async function dictionary() {
  if (db) {
    try {
      const pages = await wikiRows("wiki_dictionary");
      if (pages.length) return { pages, online: true };
    } catch { /* DB 업데이트 전에도 초기 사전을 읽을 수 있다. */ }
  }
  return { pages: initialPages, online: false, unavailable: Boolean(db) };
}

export async function wikiCall(name, args) {
  const { data, error } = await db.rpc("wiki_" + name, args);
  if (error) throw new Error(error.message);
  return data;
}
