import { h, rowLink } from "./dom.js";
import { allRows, listWorks, movedRef } from "./data.js";
import { address, findPage, links } from "./wiki-format.js";

export function related(page, pages) {
  const outgoing = links(page.body);
  const direct = new Set(outgoing.map(l => l.target && findPage(pages, l.target)?.slug).filter(Boolean));
  const refs = new Set(outgoing.filter(l => l.slug).map(l => l.slug + ":" + l.ref));
  return pages.filter(c => c.slug !== page.slug).flatMap(c => {
    const other = links(c.body);
    const incoming = other.some(l => l.target && findPage(pages, l.target)?.slug === page.slug);
    const common = other.some(l => refs.has(l.slug + ":" + l.ref));
    return incoming || direct.has(c.slug) || common ? [{ page: c, incoming, outgoing: direct.has(c.slug), common }] : [];
  });
}

export function graph(page, pages) {
  const edges = related(page, pages);
  const sources = links(page.body).filter(l => l.slug);
  if (!edges.length && !sources.length) return null;
  const tree = h("ul", { class: "source-tree" });
  const panel = h("details", {}, h("summary", {}, "개념 → 저자 → 작품 → 구절"), tree);
  panel.ontoggle = async () => {
    if (!panel.open) return;
    tree.replaceChildren(h("li", {}, "조회 중…"));
    try {
      const catalog = new Map((await listWorks()).map(w => [w.slug, w]));
      const authors = new Map();
      for (const {slug, ref} of sources) {
        const id = slug.split("-")[0];
        if (!authors.has(id)) authors.set(id, new Map());
        const works = authors.get(id);
        if (!works.has(slug)) works.set(slug, new Set());
        works.get(slug).add(ref);
      }
      tree.replaceChildren(h("li", {}, page.name, h("ul", {}, [...authors].map(([id, works]) =>
        h("li", {}, h("a", { href: "#/author/" + id }, catalog.get(works.keys().next().value)?.author_ko || id),
          h("ul", {}, [...works].map(([slug, refs]) => h("li", {},
            h("a", { href: "#/work/" + slug }, catalog.get(slug)?.title_ko || slug),
            [...refs].map(ref => [" · ", h("a", { href: rowLink(slug, ref) }, ref)])))))))));
    } catch { tree.replaceChildren(h("li", {}, "작품 조회 실패 · 다시 열어 주세요.")); }
  };
  const filter = h("select", { "aria-label": "관계 유형" },
    [["all", "전체"], ["outgoing", "본문 링크"], ["incoming", "역링크"], ["common", "공통 구절"],
      ["both", "서로 연결된 문서"]].map(([value, label]) => h("option", { value }, label)));
  const output = h("div");
  function draw() {
    const selected = edges.filter(e => filter.value === "both" ? e.incoming && e.outgoing :
      filter.value === "all" || e[filter.value]);
    if (!selected.length) return output.replaceChildren(h("p", {}, "이 유형의 연결이 없습니다."));
    const view = h("div");
    const switcher = h("select", { "aria-label": "관계도 표시 범위" },
      Array.from({ length: Math.ceil(selected.length / 10) }, (_, index) =>
        h("option", { value: index }, (index * 10 + 1) + "–" + Math.min(selected.length, index * 10 + 10) + "번째 연결")));
    const paint = () => view.replaceChildren(diagram(page, selected, Number(switcher.value) * 10));
    switcher.onchange = paint;
    paint();
    output.replaceChildren(...(selected.length > 10 ? [switcher] : []), view);
  }
  filter.addEventListener("change", draw);
  draw();
  return h("details", {}, h("summary", {}, "개념 관계도 및 역링크 · " + edges.length), edges.length > 0 && [filter, output], sources.length > 0 && panel);
}

function diagram(page, edges, start) {
  const svg = (tag, attrs, text) => {
    const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
    if (text) el.textContent = text;
    return el;
  };
  const shown = edges.slice(start, start + 10);
  const height = Math.max(100, shown.length * 43);
  const pic = svg("svg", { viewBox: "0 0 490 " + height, width: "100%", "aria-hidden": "true" });
  const short = s => s.length > 10 ? s.slice(0, 9) + "…" : s;
  const node = (x, y, text, target) => {
    const group = target ? svg("a", { href: address(target), tabindex: -1 }) : svg("g", {});
    pic.append(group);
    group.append(svg("title", {}, text), svg("rect", { x, y: y - 16, width: 164, height: 32, rx: 8, fill: "currentColor", opacity: ".09" }),
      svg("text", { x: x + 82, y: y + 5, "text-anchor": "middle", fill: "currentColor", "font-size": 15 }, short(text)));
  };
  node(0, height / 2, page.name);
  shown.forEach((edge, i) => {
    const y = (i + .5) * height / shown.length;
    pic.append(svg("line", { x1: 164, y1: height / 2, x2: 326, y2: y, stroke: "currentColor",
      "stroke-dasharray": edge.outgoing || edge.incoming ? "none" : "5 5" }));
    const direction = edge.incoming && edge.outgoing ? "↔" : edge.incoming ? "←" : edge.outgoing ? "→" : "≈";
    pic.append(svg("text", { x: 298, y: y - 5, fill: "currentColor", "font-size": 16 }, direction));
    node(326, y, edge.page.name, edge.page);
  });
  return h("div", {}, pic,
    h("p", { class: "notes" }, "화살표는 링크 방향, 점선은 공통 구절입니다. 그림에는 최대 10개, 목록에는 전체 " + edges.length + "개를 표시합니다."),
    h("ul", {}, edges.map(e => h("li", {}, h("a", { href: address(e.page) }, e.page.name), " · ",
      [e.incoming && "역링크", e.outgoing && "본문 링크", e.common && "공통 구절"].filter(Boolean).join(" · ")))));
}

export function checkText(body, pages) {
  const refs = links(body);
  const errors = [];
  if (!refs.some(l => l.slug) && !/^\[\^[\w-]+\]:\s*\S/m.test(body)) errors.push("출처 필요");
  if (body.split("[[").length - 1 !== refs.length) errors.push("위키 링크 문법 확인");
  for (const l of refs) if (l.target && !findPage(pages, l.target)) errors.push("없는 개념 · " + l.target);
  const marks = [...body.matchAll(/\[\^([\w-]+)\](?!:)/g)];
  for (const [, id] of marks) {
    if (!body.split("\n").some(line => line.startsWith("[^" + id + "]:") && line.split(":").slice(1).join("").trim()))
      errors.push("각주 누락 · " + id);
  }
  return [...new Set(errors)];
}

// 버튼을 누를 때만 인용된 작품을 한 편씩 읽는다. 판본이 바뀐 주소는 별도 표시한다.
export function compareSources(readBody, pages) {
  const output = h("div", { role: "status" });
  const button = h("button", { type: "button", onclick: async () => {
    button.disabled = true;
    const body = readBody();
    output.textContent = "인용을 대조하고 있습니다.";
    const warnings = checkText(body, pages);
    const definitions = new Set();
    const used = new Set([...body.matchAll(/\[\^([\w-]+)\](?!:)/g)].map(m => m[1]));
    body.split("\n").forEach((line,index) => {
      const def = /^\[\^([\w-]+)\]:/.exec(line.trim());
      if (def) {
        if (definitions.has(def[1])) warnings.push("중복 각주 · " + def[1]);
        if (!used.has(def[1])) warnings.push("연결되지 않은 각주 · " + def[1]);
        definitions.add(def[1]);
      } else if (line.trim() && !/^\s*#/.test(line) && !links(line).some(l => l.slug)
          && !/\[\^[\w-]+\]/.test(line)) {
        warnings.push((index+1) + "행 · 출처 확인 권장 · " + line.trim().slice(0,50));
      }
    });
    const grouped = new Map();
    for (const ref of links(body).filter(l => l.slug)) {
      if (!grouped.has(ref.slug)) grouped.set(ref.slug, new Set());
      grouped.get(ref.slug).add(ref.ref);
    }
    const authors = new Map();
    try {
      const catalog = new Map((grouped.size ? await listWorks() : []).map(w => [w.slug, w]));
      for (const [slug, refs] of grouped) {
        if (!output.isConnected || body !== readBody()) break;
        const work = catalog.get(slug);
        if (!work) { warnings.push("수록되지 않은 작품 · " + slug); continue; }
        try {
          const rows = new Map((await allRows(slug)).rows.map(row => [row.ref, row]));
          for (const ref of refs) {
            const now = rows.has(ref) ? ref : await movedRef(slug, ref);
            const row = rows.get(now);
            if (!row) { warnings.push("없는 구절 · " + slug + " " + ref); continue; }
            if (now !== ref) warnings.push("이동된 구절 · " + ref + " → " + now);
            const author = work.author_ko || work.author;
            if (!authors.has(author)) authors.set(author, []);
            authors.get(author).push(h("blockquote", {}, h("a", { href: rowLink(slug, now) }, work.title_ko + " " + now),
              h("p", { lang: work.lang }, row.text), h("p", {}, row.rev?.body || "미번역")));
          }
        } catch { warnings.push("확인 실패 · " + slug); }
      }
      output.replaceChildren(h("p", {}, "구절의 존재와 각주 형식만 확인합니다. 해석과 서지의 정확성은 직접 확인하세요."),
        ...warnings.map(t => h("p", { class: "error" }, t)),
        ...Array.from(authors, ([author, quotes]) => h("section", {}, h("h4", {}, author), quotes)));
      if (body !== readBody()) output.textContent = "본문이 바뀌었습니다. 다시 확인하세요.";
    } catch { output.textContent = "작품 목록을 가져오지 못했습니다."; }
    finally { button.disabled = false; }
  } }, "출처 점검 및 저자별 원전 비교");
  return h("div", {}, button, output);
}
