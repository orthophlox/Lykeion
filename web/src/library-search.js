import { db } from "./data.js";
import { h } from "./dom.js";
import { fold } from "./original-index.js";
import { dictionary } from "./wiki-data.js";
import { address, links } from "./wiki-format.js";
import { resourceMatches, resourceCitation } from "./resource-format.js";

async function references(scope, active) {
  if (!db) {
    const response = await fetch("./search/reading.json", { signal: AbortSignal.timeout(20000) });
    if (!response.ok) throw new Error();
    return response.json();
  }
  const rows = [];
  for (let i = 0; active(); i += 500) {
    let request = db.from("resources").select("work_slug,title,kind,author,publisher,year,isbn,grp,note,url");
    if (scope && !scope.startsWith("@")) request = request.eq("work_slug", scope);
    const { data, error } = await request.order("id").range(i, i + 499).abortSignal(AbortSignal.timeout(20000));
    if (error) throw error;
    rows.push(...data);
    if (data.length < 500) break;
  }
  return rows;
}

function group(title, search) {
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
        items.append(...hits.slice(offset, offset + 10).map(([href, text]) => h("li", {}, h("a", { href }, text))));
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
  if (!target || target === "concepts") result.push(group("철학 사전", async () => {
    const { pages, online } = await dictionary();
    const needle = fold(query);
    const hits = pages.filter(p => needle && fold([p.name,p.terms,p.slug,...(p.aliases ?? []),p.body].join(" ")).includes(needle)
      && (!scope || links(p.body).some(link => titles.has(link.slug))))
      .map(p => [address(p), p.name + " · " + p.terms]);
    return { hits, notice: [!online && "초기 수록본을 검색했습니다.", scope && "선택한 작품의 원전 링크가 있는 문서만 표시합니다."].filter(Boolean).join(" ") };
  }));
  if (!target || target === "resources") result.push(group("참고문헌", async active => {
    const rows = await references(scope, active);
    return { hits: rows.filter(r => titles.has(r.work_slug) && resourceMatches(r, query)).map(r => [
      "#/reading/" + encodeURIComponent(r.work_slug) + "/" + encodeURIComponent(query),
      titles.get(r.work_slug) + " · " + resourceCitation(r),
    ]) };
  }));
  return result;
}
