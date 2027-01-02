import { readerBar } from "./reader-bar.js";
// 문단 단위 보기: 번역문을 절(17a …)이나 장 단위의 문단으로 이어 보여 준다. 고치는 화면이 아니다.
import { allRows, movedRef } from "./data.js";
import { h, rowLink } from "./dom.js";
import { paragraphGroups } from "./reading-position.js";
import { findRow } from "./references.js";
import { orderedSections } from "./sections.js";
import { speakerName } from "./speakers.js";

export async function flowView(slug, at = "") {
  const { work, rows } = await allRows(slug);
  const groups = paragraphGroups(rows);
  const target = at ? findRow(rows, await movedRef(slug, at)) : null;
  const done = rows.filter((r) => r.rev).length;
  const sections = await orderedSections(slug, rows);
  // 그 문단에서 시작하는 목차 제목
  const byRef = new Map();
  for (const section of sections) {
    if (!byRef.has(section.ref)) byRef.set(section.ref, []);
    byRef.get(section.ref).push(section.title);
  }
  const titles = (g) => g.rows.flatMap(row => (byRef.get(row.ref) ?? []).map(title => h("h3", {}, title)));
  const article = h("div", { class: "flow", "data-slug": slug }, groups.map((g) => {
    const translated = g.rows.some((r) => r.rev);
    const selected = target && g.rows.some(row => row.ref === target.ref);
    return h("section", { "data-ref": g.rows[0].ref, "data-anchor-ref": selected ? target.ref : null,
      class: selected ? "target" : null, tabindex: selected ? "-1" : null,
      "aria-label": selected ? `문단 ${g.place}` : null }, titles(g),
      h("h2", {}, h("a", { href: rowLink(slug, selected ? target.ref : g.rows[0].ref) }, g.place)),
      h("p", { class: "original", lang: work.lang }, g.rows.map((r) => (r.speaker ? `${r.speaker} ${r.text}` : r.text)).join(" ")),
      // 번역이 빠진 줄이 있으면 …로 표시해 이어진 글로 오해하지 않게 한다.
      translated ? h("p", {}, g.rows.map((r) => `${r.speaker ? `${speakerName(slug, r.speaker)}: ` : ""}${r.rev?.body ?? "…"}`).join(" ")) : h("p", { class: "missing" }, "(아직 번역이 없습니다)"));
  }));
  const toggle = h("button", { type: "button", "aria-pressed": "false" }, "원문 함께");
  toggle.addEventListener("click", () => toggle.setAttribute("aria-pressed", String(article.classList.toggle("show-src"))));
  return [
    h("div", { class: "toolbar no-print" }, h("a", { href: target ? rowLink(slug, target.ref) : `#/w/${encodeURIComponent(slug)}` }, "← 줄(행) 단위"), toggle),
    h("h1", {}, work.title_ko),
    h("p", { class: "lead" }, `${work.author_ko} · 번역 ${done}/${rows.length}줄 · AI 초벌과 검토 전 번역이 섞여 있을 수 있습니다.`),
    at && !target && h("p", { class: "error", role: "status" }, `${at} 줄을 찾지 못했습니다.`),
    readerBar(article, slug, true),
    article,
  ];
}
