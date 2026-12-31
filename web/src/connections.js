import { h, rowLink } from "./dom.js";
import { syncPanel } from "./personal.js";
import { validate } from "./research-store.js";
import { allRows, listWorks, movedRef } from "./data.js";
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
  const report = h("div", { role: "status" });
  function change(fn) {
    localStorage.setItem(key, JSON.stringify(validate(fn(read()),"connections")));
    report.replaceChildren();
    draw();
    return true;
  }
  const check = h("button", { type: "button", onclick: async () => {
    check.disabled = true;
    report.textContent = "현재 원문과 대조 중…";
    try {
      const pairs = read(), issues = [];
      const byWork = new Map();
      for (const x of pairs.flat()) {
        if (!byWork.has(x.slug)) byWork.set(x.slug,new Set());
        byWork.get(x.slug).add(x.ref);
      }
      for (const [slug,refs] of byWork) {
        if (!panel.isConnected) return;
        const title = names.get(slug) || slug;
        try {
          const {rows} = await allRows(slug,{textOnly:true});
          const present = new Set(rows.map(row => row.ref));
          const split = new Set(rows.filter(r => /\+\d+$/.test(r.ref)).map(r => r.ref.replace(/\+\d+$/,"")));
          for (const original of refs) {
            if (present.has(original) && !split.has(original)) continue;
            const dest = await movedRef(slug,original);
            const prefix = title + " " + original + " · ";
            if (present.has(original)) {
              issues.push(h("li", {}, prefix, h("a", {href:rowLink(slug,original)}, "분할된 구절 확인")));
            } else if (present.has(dest)) {
              issues.push(h("li", {}, prefix, h("a", {href:rowLink(slug,dest)}, "병합 위치 " + dest),
                h("button", { type:"button", onclick: () => {
                  try {
                    if (confirm(prefix + dest + "로 연결을 변경할까요?")) {
                      change(all => all.map(pair => pair.map(x => x.slug === slug && x.ref === original ? {slug,ref:dest} : x)));
                      status.textContent = "연결을 변경했습니다.";
                    }
                  } catch { status.textContent = "중복·자기 연결 또는 저장 오류로 변경하지 못했습니다."; }
                } }, "병합 위치로 변경")));
            } else {
              issues.push(h("li", {}, prefix + "현재 본문에 없는 번호"));
            }
          }
        } catch { issues.push(h("li", {}, title + " · 원문 조회 실패, 다시 검사하세요.")); }
      }
      if (JSON.stringify(read()) !== JSON.stringify(pairs)) throw Error();
      report.replaceChildren("연결 " + pairs.length + "개 검사 · 확인 필요 " + issues.length + "건", h("ul",{},issues));
    } catch { report.textContent = "기록이 변경되었거나 검사에 실패했습니다. 다시 시도하세요."; }
    finally { check.disabled = false; }
  } }, "저장한 연결 전체 검사");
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
            change(() => next);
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
      change(() => [...pairs, [a,b]]);
      status.textContent = a.ref + " ↔ " + b.ref + " 연결을 저장했습니다.";
    } catch { status.textContent = "작품과 기기 저장소를 확인하세요."; }
  } }, source, target, ref, h("button", { type: "submit" }, "구절 연결"));
  const panel = h("details", {}, h("summary", {}, "구절 상호 참조"),
    h("p", {}, "직접 연결한 구절은 이 브라우저에서 양쪽에 표시됩니다. 사전에서 함께 인용한 구절도 표시합니다."), form, status, output, check, report, syncPanel(owner, read, change, "connections"));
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
