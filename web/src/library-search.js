import { marked } from "./find-tools.js";
import { authorKey } from "./term-results.js";
import { db } from "./data.js";
import { h } from "./dom.js";
import { fold } from "./original-index.js";
import { dictionary } from "./wiki-data.js";
import { address, links } from "./wiki-format.js";
import { resourceMatches, resourceCitation } from "./resource-format.js";

async function references(scope, active, query, titles) {
  if (!db) {
    const response = await fetch("./search/reading.json", { signal: AbortSignal.timeout(20000) });
    if (!response.ok) throw new Error();
    return (await response.json()).filter(row => titles.has(row.work_slug) && resourceMatches(row,query));
  }
  const words = [...new Set(query.normalize("NFKD").replace(/\p{M}/gu,"").toLowerCase().split(/\s+/).filter(Boolean))];
  if (!words.length || !titles.size) return [];
  // Only send literal fragments; resourceMatches checks punctuation and all remaining words.
  const parts = words.flatMap(w => w.match(/[a-z0-9α-ρτ-ω가-힣ᄀ-ᇿ]+/gu) || []);
  const rows = [];
  let after = 0;
  while (active()) {
    let request = db.from("resource_search").select("id,work_slug,title,kind,author,publisher,year,isbn,grp,note,url")
      .gt("id",after).order("id").limit(500);
    if (scope && titles.size <= 60) request = request.in("work_slug",[...titles.keys()]);
    for (const part of parts.slice(0,8)) request = request.like("searchable","%" + part.slice(0,80) + "%");
    const { data, error } = await request.abortSignal(AbortSignal.timeout(20000));
    if (error) throw error;
    rows.push(...data.filter(row => titles.has(row.work_slug) && resourceMatches(row,query)));
    if (data.length < 500) break;
    after = data.at(-1).id;
  }
  return rows;
}

function group(query, title, search) {
  const start = location.hash;
  const active = () => start === location.hash;
  const panel = h("section", { "aria-label": title });
  async function run() {
    panel.textContent = title + " 검색 중…";
    try {
      const { hits, notice } = await search(active);
      if (!active()) return;
      let offset = 0;
      const items = h("ul");
      const more = h("button", { type: "button", onclick: append }, title + " 다음 10건 표시");
      function append() {
        items.append(...hits.slice(offset, offset + 10).map(([href, text]) => h("li", {}, h("a", { href }, marked(text, query)))));
        offset += 10;
        more.hidden = offset >= hits.length;
      }
      append();
      panel.replaceChildren(h("h2", {}, title + " · " + hits.length + "건"), items, more);
      if (notice) panel.append(h("p", { class: "notes" }, notice));
    } catch {
      panel.replaceChildren(title + " 검색 실패 ", h("button", { onclick: run }, "다시 시도"));
    }
  }
  run();
  return panel;
}

export function librarySearch(query, scope, works, target) {
  const titles = new Map(works.map(w => [w.slug, w.title_ko]));
  const result = [];
  if (!target || target === "catalog") {
    const words = fold(query).split(" ").filter(Boolean);
    const matches = text => words.length && words.every(word => fold(text).includes(word));
    const authors = new Map();
    const books = [];
    for (const w of works) {
      const author = w.author_ko + " " + w.author;
      if (matches(author)) authors.set(authorKey(w.slug), w.author_ko);
      if (matches(author + " " + w.title_ko + " " + w.title))
        books.push(["#/work/" + encodeURIComponent(w.slug), w.title_ko + " · " + w.author_ko]);
    }
    if (authors.size || books.length || target === "catalog") result.push(group(query, "저자·작품", async () => ({
      hits: [...Array.from(authors, ([id, name]) => ["#/author/" + encodeURIComponent(id), "저자 · " + name]), ...books],
    })));
  }
  if (!target || target === "concepts") result.push(group(query, "철학 사전", async () => {
    const { pages, online } = await dictionary();
    const needle = fold(query);
    const hits = pages.filter(p => needle && fold([p.name,p.terms,p.slug,...(p.aliases ?? []),p.body].join(" ")).includes(needle)
      && (!scope || links(p.body).some(link => titles.has(link.slug))))
      .map(p => [address(p), p.name + " · " + p.terms]);
    return { hits, notice: [!online && "초기 수록본을 검색했습니다.", scope && "선택한 작품의 원전 링크가 있는 문서만 표시합니다."].filter(Boolean).join(" ") };
  }));
  if (!target || target === "resources") result.push(group(query, "참고문헌", async active => {
    const rows = await references(scope, active, query, titles);
    return { hits: rows.map(r => [
      "#/reading/" + encodeURIComponent(r.work_slug) + "/" + encodeURIComponent(query),
      titles.get(r.work_slug) + " · " + resourceCitation(r),
    ]) };
  }));
  return result;
}
