import { h, rowLink } from "./dom.js";
import { allRows, listWorks } from "./data.js";
import { state } from "./state.js";
import { findRow } from "./references.js";
import { dictionary } from "./wiki-data.js";
import { links, address } from "./wiki-format.js";

export function connections(work, list) {
  const owner = state.user?.id ?? "guest";
  const key = "exarchivo.connections." + owner;
  const source = h("select", { "aria-label": "연결할 현재 구절" },
    [...list.children].map(el => h("option", { selected: el.classList.contains("target") }, el.dataset.ref)));
  const target = h("select", { "aria-label": "연결할 작품", required: true });
  const ref = h("input", { required: true, maxlength: 80, placeholder: "예: 17a#2", "aria-label": "상대 구절" });
  const output = h("div"), status = h("p", { role: "status" });
  const names = new Map();
  let pages = [];
  function read() {
    if (owner !== (state.user?.id ?? "guest")) throw Error();
    return JSON.parse(localStorage.getItem(key) || "[]");
  }
  function draw() {
    const here = x => x.slug === work.slug && x.ref === source.value;
    const link = x => h("a", { href: rowLink(x.slug, x.ref) }, (names.get(x.slug) || x.slug) + " " + x.ref);
    const items = [];
    for (const [a,b] of read()) {
      if (!here(a) && !here(b)) continue;
      items.push(h("li", {}, here(a) ? "연결 → " : "역참조 ← ", link(here(a) ? b : a),
        h("button", { onclick: () => {
          try {
            const next = read().filter(pair => JSON.stringify(pair) !== JSON.stringify([a,b]));
            localStorage.setItem(key, JSON.stringify(next));
            draw();
          } catch { status.textContent = "연결을 삭제하지 못했습니다."; }
        } }, "연결 삭제")));
    }
    for (const p of pages) {
      const refs = links(p.body).filter(x => x.slug);
      if (refs.some(here)) items.push(h("li", {}, h("a", { href: address(p) }, p.name),
        refs.filter(x => !here(x)).map(x => [" · ", link(x)])));
    }
    output.replaceChildren(items.length ? h("ul", {}, items) : "연결된 구절이 없습니다.");
  }
  source.onchange = draw;
  const form = h("form", { class: "inline", onsubmit: async e => {
    e.preventDefault();
    const a = { slug: work.slug, ref: source.value }, slug = target.value, wanted = ref.value;
    try {
      const row = findRow((await allRows(slug, { textOnly: true })).rows, wanted);
      if (!row) { status.textContent = "해당 구절을 찾지 못했습니다."; return; }
      const b = { slug, ref: row.ref };
      const same = (x,y) => x.slug === y.slug && x.ref === y.ref;
      const pairs = read();
      if (same(a,b) || pairs.some(pair => pair.some(x => same(x,a)) && pair.some(x => same(x,b)))) {
        status.textContent = "같은 구절이거나 이미 연결된 구절입니다."; return;
      }
      localStorage.setItem(key, JSON.stringify([...pairs, [a,b]]));
      status.textContent = a.ref + " ↔ " + b.ref + " 연결을 저장했습니다.";
      draw();
    } catch { status.textContent = "작품과 기기 저장소를 확인하세요."; }
  } }, source, target, ref, h("button", { type: "submit" }, "구절 연결"));
  const panel = h("details", {}, h("summary", {}, "구절 상호 참조"),
    h("p", {}, "직접 연결한 구절은 이 브라우저에서 양쪽에 표시됩니다. 사전에서 함께 인용한 구절도 표시합니다."), form, status, output);
  panel.ontoggle = async () => {
    if (!panel.open) return;
    try {
      const [works, result] = await Promise.all([listWorks(), dictionary()]);
      pages = result.pages;
      if (!target.length) for (const w of works) {
        names.set(w.slug, w.title_ko);
        target.add(new Option(w.author_ko + " · " + w.title_ko, w.slug));
      }
      draw();
    } catch { status.textContent = "연결을 읽지 못했습니다. 다시 열어 주세요."; }
  };
  return panel;
}
