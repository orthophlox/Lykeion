import { workFinder } from "./work-finder.js";
import { activeReference, readerControls } from "./reader-navigation.js";
import { checkpoint } from "./journal.js";
import { h, rowLink } from "./dom.js";
import { paragraphLink, readingReference } from "./reading-position.js";
import { dictionary } from "./wiki-data.js";
import { address, renderBody, terms } from "./wiki-format.js";
import { fold } from "./original-index.js";

export function readerBar(root, slug, flow, rows) {
  const action = (label, onclick) => h("button", { type: "button", onclick }, label);
  const mode = action(flow ? "줄 보기" : "집중 읽기", () => {
    const ref = activeReference(root) ?? readingReference(root.querySelectorAll(flow ? "section[data-ref]" : "article[data-ref]"), innerHeight);
    location.hash = flow ? (ref ? rowLink(slug, ref) : "#/w/" + encodeURIComponent(slug)) : paragraphLink(slug, ref);
  });
  const input = h("input", { type: "text", maxlength: 100, "aria-label": "본문 개념 검색", placeholder: "예: 영혼, ψυχή" });
  const results = h("div", { "aria-live": "polite" });
  const dialog = h("dialog", { class: "reader-dict", "aria-label": "철학 개념 찾기" },
    h("div", { class: "lex-head" }, h("strong", {}, "철학 사전"), action("닫기", () => dialog.close())),
    h("label", {}, "본문에서 단어를 선택한 뒤 열거나 직접 입력하세요.", input), results);
  let data;
  function draw() {
    if (!data) return;
    const key = fold(input.value);
    const hits = [];
    for (const page of data.pages) {
      const names = [page.name, ...terms(page), page.slug].map(fold);
      if (!key || names.some(name => name.includes(key))) hits.push({ page, exact: names.includes(key) });
    }
    hits.sort((a, b) => Number(b.exact) - Number(a.exact));
    results.replaceChildren();
    if (data.unavailable) results.append(h("p", {}, "연결이 불안정해 초기 수록본을 표시합니다."));
    if (!hits.length) results.append(h("p", {}, "일치하는 개념이 없습니다. 더 짧은 단어로 찾아보세요."));
    for (const { page } of hits.slice(0, 12)) {
      const entry = h("details", { open: hits.length === 1 || (key && hits[0].exact && page === hits[0].page) || false },
        h("summary", {}, page.name + " · " + page.terms),
        renderBody(page.body.split("\n")[0], data.pages),
        h("a", { href: address(page) }, "문서 전체 보기"));
      results.append(entry);
    }
    if (hits.length > 12) results.append(h("p", {}, "첫 12건입니다. 검색어를 더 입력해 주세요."));
  }
  input.addEventListener("input", draw);
  const highlight = action("선택한 구절 강조·메모", () => {
    dialog.close();
    root.dispatchEvent(new CustomEvent("notebook-entry", { detail: selected }));
  });
  let selected = null;
  dialog.insertBefore(highlight, results);
  const lookup = action("개념 찾기", async () => {
    const selection = window.getSelection();
    input.value = selection && root.contains(selection.anchorNode) && root.contains(selection.focusNode)
      ? selection.toString().trim().slice(0, 100) : "";
    const row = selection?.anchorNode?.parentElement?.closest("article[data-ref]");
    selected = !flow && row && root.contains(row) && row.contains(selection.focusNode) && selection.toString().trim()
      ? { ref: row.dataset.ref, text: selection.toString().trim() } : null;
    highlight.hidden = !selected || selected.text.length > 2000;
    dialog.showModal();
    input.focus();
    if (!data) {
      results.textContent = "사전을 불러오는 중…";
      data = await dictionary();
    }
    draw();
  });
  return h("div", { class: "reader-bar no-print", role: "group", "aria-label": "독서 도구" },
    mode, lookup, workFinder(root, rows, flow), checkpoint(slug, () => activeReference(root) ?? readingReference(root.querySelectorAll(flow ? "section[data-ref]" : "article[data-ref]"), innerHeight)), action("설정", () => document.querySelector("#prefs-button").click()),
    action("맨 위", () => window.scrollTo(0, 0)), dialog, readerControls(root, rows, flow));
}
