import { pathFor } from "./reader-navigation.js";
import { readerBar } from "./reader-bar.js";
import { resultNavigation } from "./search.js";
import { crossReferences, referenceIndex } from "./wiki-format.js";
import { dictionary } from "./wiki-data.js";
import { research } from "./research.js";
// 화면: 작품 목록, 작품 본문, 최근 수정. (검색·표기집·검토·관리는 각자의 파일) 각 함수는 화면에 넣을 요소 목록을 돌려준다.
import { citeButton, reportButton } from "./actions.js";
import { lineButton } from "./lines.js";
import { rollbackButton } from "./admin.js";
import { talkButton } from "./comments.js";
import { DAMAGE, damageKinds } from "./damage.js";
import { allRows, db, PAGE_SIZE, listMarks, loadWork, recent, movedRef } from "./data.js";
import { h, refLabel, rowLink } from "./dom.js";
import { layout } from "./layout.js";
import { originalText } from "./lexicon.js";
import { canMark, starButton } from "./marks.js";
import { orderedSections, tocBox } from "./sections.js";
import { paragraphLink } from "./reading-position.js";
import { speakerName } from "./speakers.js";
import { extras, findRow, meterLine, permalink, toolbar } from "./reading.js";
import { state, statusOf, when, who } from "./state.js";
import { translationView } from "./translation.js";

// at: 바로 갈 줄의 ref (고유 링크). 있으면 page 대신 그 줄이 있는 쪽을 연다.
// ← → 키로 앞뒤 쪽. 글을 쓰거나 고르는 중, 단어 분석 창이 열려 있을 때는 아니다.
window.addEventListener("keydown", (event) => {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  if (event.target.closest?.("input, textarea, select") || !document.querySelector("#lexicon").hidden) return;
  if (event.key === "ArrowLeft" || event.key === "ArrowRight") document.querySelector(`.pager a[data-key="${event.key}"]`)?.click();
});

function moreButton() {
  const button = h("button", { type: "button", class: "talk more", "aria-expanded": "false", "aria-label": "이 줄의 도구" }, "⋯");
  button.addEventListener("click", () => {
    button.setAttribute("aria-expanded", String(button.parentElement.classList.toggle("open")));
  });
  return button;
}

// 원문이 손상된 줄에는 원문 칸 아래에 무엇이 문제인지 적는다.
function damageMarks(passage, work) {
  const kinds = damageKinds(passage.text, work.lang, passage.rev?.notes);
  return kinds.length > 0 && h("p", { class: "damage-line" },
    kinds.map((k) => h("a", { class: "damage", href: `#/damaged/${encodeURIComponent(work.slug)}` }, DAMAGE[k])));
}

export async function workView(slug, page, at) {
  let target = null;
  if (at) {
    at = await movedRef(slug, at);
    target = findRow((await allRows(slug, { textOnly: true })).rows, at);
    if (target) page = Math.ceil(target.seq / PAGE_SIZE);
  }
  const [{ work, passages, total }, { meter }, marks, { rows }, { pages: wikiPages }] = await Promise.all(
    [loadWork(slug, page), extras(slug), canMark() ? listMarks() : [], allRows(slug, { textOnly: true }), dictionary()]);
  const refs = referenceIndex(wikiPages);
  const sections = await orderedSections(slug, rows);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const href = (n) => `#/w/${encodeURIComponent(slug)}/${n}`;
  // data-key: 아래의 ← → 키가 누를 링크.
  const link = (n, label, key) => (n >= 1 && n <= pages ? h("a", { href: href(n), "data-key": key }, label) : h("span"));
  const pick = () => {
    const select = h("select", { "aria-label": "쪽 고르기", onchange: () => { location.hash = href(select.value); } },
      Array.from({ length: pages }, (_, i) => h("option", { value: i + 1 }, `${i + 1} / ${pages} · ${refLabel(rows[i * PAGE_SIZE]?.ref ?? "")}`)));
    select.value = String(page);
    return select;
  };
  const pager = () => h("div", { class: "pager" }, link(page - 1, "← 앞", "ArrowLeft"), pick(), link(page + 1, "뒤 →", "ArrowRight"));
  // 쪽이 말 중간에서 시작하면 첫 줄에도 누구의 말인지 적는다.
  const carried = rows.slice(0, (page - 1) * PAGE_SIZE + 1).findLast((r) => r.speaker)?.speaker;
  const speakerAt = (p) => {
    const mark = p.speaker || (p === passages[0] && carried);
    return mark ? speakerName(slug, mark) : "";
  };
  const list = h("div", { class: "rows", "data-slug": slug }, passages.map((p) => {
    const article = h("article", { id: `p${p.seq}`, "data-ref": p.ref, class: target?.ref === p.ref ? "line target" : "line" });
    const columns = {
      side: h("div", { class: "side" }, permalink(slug, p.ref, p === passages[0]), moreButton(),
        h("a", { class: "talk", href: paragraphLink(slug, p.ref) }, "문단 보기"),
        talkButton(p, article), citeButton(work, p), reportButton(p), starButton(slug, p, marks), lineButton(slug, p, article, p.seq === total)),
      original: h("div", { class: "source-column" }, p.speaker && h("b", { class: "speaker", lang: work.lang }, p.speaker), originalText(p, work, wikiPages), damageMarks(p, work), crossReferences(refs, slug, p), meter?.[p.ref] && meterLine(meter[p.ref])),
      translation: translationView(p, state.render, speakerAt(p), (rev) => citeButton(work, { ...p, rev })),
    };
    article.append(...[
      ...layout.columns.order.map((id) => columns[id]),
    ].filter(Boolean));
    if (target?.ref === p.ref) {
      const nav = resultNavigation(article);
      if (nav) article.prepend(nav);
    }
    return article;
  }));
  return [
    pathFor(work, "줄 보기"), h("h1", {}, work.title_ko),
    h("p", { class: "lead" }, `${work.author_ko} · `, h("i", { lang: work.lang }, `${work.author}, ${work.title}`), " · ",
      h("a", { href: `#/work/${encodeURIComponent(work.slug)}` }, "작품 개요"), 
      /^https?:\/\//.test(work.source_url) ? [" (", h("a", { href: work.source_url, rel: "noopener", target: "_blank" }, "원본"), ")"] : ""),
    at && !target && h("p", { class: "error" }, `${at} 줄을 찾지 못했습니다.`),
    toolbar({ work, passages, list, meter }),
    research(work, rows, list),
    tocBox(slug, rows, sections),
    pager(),
    h("p", { class: "notes no-print" }, state.user ? "원문의 낱말을 누르면 문법 분석과 사전이 나옵니다." : "로그인하면 원어 사전과 문법 분석을 이용할 수 있습니다. 철학 사전은 누구나 열 수 있습니다."),
    readerBar(list, slug, false, rows),
    list,
    pager(),
  ];
}

export async function recentView() {
  if (!db) return [h("p", {}, "DB가 연결되어야 수정 기록을 볼 수 있습니다.")];
  const rows = await recent();
  return [h("h1", {}, "최근 수정"), rows.length === 0 && h("p", {}, "아직 수정이 없습니다."),
    h("ul", { class: "recent" }, rows.map((r) => {
      const { work, ref } = r.passage;
      return h("li", {},
        h("a", { href: rowLink(work.slug, ref) }, `${work.title_ko} ${refLabel(ref)}`),
        h("div", { class: "meta" }, h("span", { class: statusOf(r)[1] }, statusOf(r)[0]), h("span", {}, who(r)),
          h("time", {}, when(r.created_at))),
        r.comment && h("p", { class: "comment" }, r.comment),
        rollbackButton(r));
    }))];
}
