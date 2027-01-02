import { h } from "./dom.js";
import { fold } from "./original-index.js";
import { address, findPage, links, renderBody, terms } from "./wiki-format.js";
import { dictionary } from "./wiki-data.js";

export function definition(page, pages) {
  const lines = page.body.split("\n").map(s => s.trim()).filter(Boolean);
  const lead = lines.find(s => !/^(#|\[\^|[-*] )/.test(s)) || lines[0] || "";
  const related = new Set();
  for (const {target} of links(page.body)) {
    const other = target && findPage(pages,target);
    if (other && other.slug !== page.slug) related.add(other);
    if (related.size === 4) break;
  }
  return h("div", {class:"concept-definition"},
    h("small",{},page.approved === page.version ? "검토 완료 · " + page.version + "판" : "검토 대기 · " + page.version + "판"),
    renderBody(lead.length > 300 ? lead.slice(0,300)+"…" : lead,pages),
    related.size > 0 && h("p",{},"관련 개념 ", [...related].map(p => [h("a",{href:address(p)},p.name)," "])),
    h("a",{href:address(page)},"문서 전체 보기"));
}

// 선택 영역의 텍스트는 서버로 보내지 않고 공개 사전과 대조한다.
export function watchConcepts(root, signal) {
  const card = h("aside",{class:"concept-preview no-print",hidden:true,"aria-label":"철학 개념 미리보기"});
  document.body.append(card);
  let timer, generation = 0, pending;
  const hide = () => { clearTimeout(timer); generation++; card.hidden = true; };
  signal.addEventListener("abort", () => { hide(); card.remove(); }, {once:true});
  document.addEventListener("pointerdown", e => { if (!card.contains(e.target)) hide(); }, {signal});
  document.addEventListener("keydown", e => { if (e.key === "Escape") hide(); }, {signal});
  window.addEventListener("scroll", hide, {signal,passive:true});
  document.addEventListener("selectionchange", () => {
    const sel = window.getSelection();
    if (!card.hidden && card.contains(document.activeElement)) return;
    hide();
    if (!sel?.rangeCount || sel.isCollapsed || !root.contains(sel.anchorNode) || !root.contains(sel.focusNode)) return;
    const line = sel.anchorNode.parentElement?.closest(".original,.translation .body,.flow > section > p");
    if (!line?.contains(sel.focusNode)) return;
    const text = sel.toString().trim();
    if (!text || text.length > 80 || !fold(text)) return;
    const range = sel.getRangeAt(0).cloneRange();
    const mine = generation;
    timer = setTimeout(async () => {
      pending ??= dictionary().finally(() => { pending = null; });
      const {pages,unavailable} = await pending;
      if (generation !== mine || !line.isConnected) return;
      const key = fold(text);
      const matches = pages.filter(p => [p.name,p.slug,...p.name.split(/[·,]|(?:와|과)\s+/u),...terms(p)].some(s => fold(s) === key));
      if (!matches.length) return;
      const rect = range.getBoundingClientRect();
      card.replaceChildren(h("button",{type:"button",onclick:hide},"닫기"),
        ...(unavailable ? [h("small",{},"연결이 불안정해 초기 수록본을 표시합니다.")] : []),
        ...matches.map(p => h("section",{},h("strong",{},p.name," · ",p.terms),definition(p,pages))));
      card.hidden = false;
      const x = Math.max(8,Math.min(rect.left,innerWidth-card.offsetWidth-8));
      const y = rect.bottom+12+card.offsetHeight < innerHeight ? rect.bottom+8 : Math.max(8,rect.top-card.offsetHeight-8);
      card.style.left = x+"px";
      card.style.top = y+"px";
    }, 320);
  }, {signal});
}
