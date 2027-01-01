import { h, rowLink } from "./dom.js";
import { allRows, listWorks } from "./data.js";
import { findRow } from "./references.js";

function pane(side, works, initial, start) {
  const select = h("select", { "aria-label": side + " 작품" }, works.map(w =>
    h("option", { value: w.slug }, w.author_ko + " · " + w.title_ko)));
  select.value = initial;
  const address = h("input", { "aria-label": side + " 줄 번호", placeholder: "줄 번호" });
  const box = h("div", { class: "parallel-text", tabindex: 0, "aria-label": side + " 본문" });
  const status = h("p", { role: "status" });
  const prev = h("button", { onclick: () => draw(offset - 12) }, "앞 12줄");
  const next = h("button", { onclick: () => draw(offset + 12) }, "뒤 12줄");
  const translated = h("input", { type: "checkbox", checked: true });
  translated.onchange = () => box.classList.toggle("source-only", !translated.checked);
  let rows = [], offset = 0, ticket = 0;
  function draw(i) {
    offset = Math.max(0, i);
    const slice = rows.slice(offset, offset + 12);
    prev.disabled = !offset;
    next.disabled = offset + 12 >= rows.length;
    address.value = slice[0]?.ref ?? "";
    status.textContent = rows.length ? (offset + 1) + "–" + (offset + slice.length) + " / " + rows.length + "줄" : "본문 없음";
    box.replaceChildren(...slice.map(row => h("section", {},
      h("a", { href: rowLink(select.value, row.ref) }, row.ref),
      h("p", { class: "original" }, row.text),
      h("p", { class: "body" }, row.rev?.body || "미번역"))));
    box.scrollTop = 0;
  }
  async function load(ref) {
    const id = ++ticket;
    rows = [];
    address.value = "";
    prev.disabled = next.disabled = true;
    box.replaceChildren();
    status.textContent = "읽는 중…";
    try {
      const result = await allRows(select.value);
      if (ticket !== id) return;
      rows = result.rows;
      draw(ref ? rows.findIndex(r => r.ref === ref) : 0);
    } catch {
      if (ticket === id) status.replaceChildren("읽기 실패 ", h("button", { onclick: () => load(ref) }, "다시 시도"));
    }
  }
  select.onchange = () => load();
  load(start);
  return h("section", { "aria-label": side + " 원전" }, select,
    h("form", { class: "jump", onsubmit: e => {
      e.preventDefault();
      const row = findRow(rows, address.value);
      if (row) draw(rows.indexOf(row));
      else status.textContent = "해당 번호를 찾지 못했습니다.";
    } }, address, h("button", {}, "이동")),
    h("div", { class: "inline" }, prev, next, h("label", {}, translated, " 번역 표시")), status, box);
}

export async function parallelView(slug, ref) {
  const works = await listWorks();
  if (!works.length) return [h("p", {}, "등록된 작품이 없습니다.")];
  const first = works.find(w => w.slug === slug) ?? works[0];
  const second = works.find(w => w.slug !== first.slug && w.author === first.author) ??
    works.find(w => w.slug !== first.slug) ?? first;
  return [h("h1", {}, "원전 병렬 읽기"), h("p", {}, "각 칸의 작품과 줄 번호를 따로 선택하세요. 줄 번호를 누르면 해당 원문으로 이동합니다."),
    h("div", { class: "parallel" }, pane("왼쪽", works, first.slug, ref), pane("오른쪽", works, second.slug))];
}
