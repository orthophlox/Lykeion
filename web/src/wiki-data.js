import { db } from "./data.js";
import { initialPages } from "./concepts.js";

export async function wikiRows(table, slug, through) {
  const rows = [];
  for (let offset = 0; ; offset += 200) {
    const columns = table === "wiki_versions" ? "version,author_id,summary,created_at,reviewed_at,restored_name" : "*";
    const fields = ["wiki_dictionary", "wiki_following"].includes(table) ? "*" :
      columns + ",writer:profiles!" + table + "_author_id_fkey(display_name)";
    let q = db.from(table).select(fields);
    if (table === "wiki_notes") q = q.eq("report", !slug);
    if (through != null) q = q.lte("version", through);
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

// 최초 조회는 최신 판 한 건, 과거 판은 이력에서 펼친 번호 한 건만 읽는다.
export async function wikiVersion(slug, version) {
  let query = db.from("wiki_versions").select("*").eq("slug", slug);
  if (version != null) query = query.eq("version", version);
  const { data, error } = await query.order("version", { ascending: false }).limit(1)
    .abortSignal(AbortSignal.timeout(20000));
  if (error || data?.[0]?.slug !== slug || (version != null && data[0].version !== version)) {
    throw new Error("판을 불러오지 못했습니다.");
  }
  return data[0];
}

// 본문은 변경 내용을 펼칠 때만 요청한다. 새 편집은 새로고침 이후에 포함한다.
export async function recentVersions(offset, through) {
  let query = db.from("wiki_versions")
    .select("slug,version,name,summary,created_at,reviewed_at,restored_name,writer:profiles!wiki_versions_author_id_fkey(display_name)");
  if (through) query = query.lte("created_at", through);
  const { data, error } = await query.order("created_at", { ascending: false })
    .order("slug").order("version", { ascending: false }).range(offset, offset + 20)
    .abortSignal(AbortSignal.timeout(15000));
  if (error || !Array.isArray(data)) throw Error();
  return data;
}
