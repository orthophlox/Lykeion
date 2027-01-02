import { watchConcepts } from "./concept-preview.js";
import { h, rowLink, refLabel, toast } from "./dom.js";
import { paragraphGroups, paragraphLink } from "./reading-position.js";
import { authorKey } from "./term-results.js";

let last, active, stop;
const modeKey = flow => "exarchivo.display." + (flow ? "flow" : "rows");
export function resetReader() {
  stop?.();
  active = last = null;
}
export function activeReference(root) {
  return active?.root === root ? active.ref : null;
}
export function currentLocation() {
  return active?.root.isConnected ? active.location : null;
}
export function savePrevious() {
  const here = currentLocation();
  if (here && here !== location.hash) last = here;
}
export function previousLink() {
  return last && last !== location.hash ? h("a", { href: last, class: "back-reader no-print" }, "이전 독서 위치로") : null;
}

export function pathFor(work, label) {
  return h("nav", { class: "crumbs no-print", "aria-label": "현재 경로" },
    h("a", { href: "#/" }, "작품"), " › ",
    h("a", { href: "#/author/" + encodeURIComponent(authorKey(work.slug)) }, work.author_ko), " › ",
    label ? [h("a", { href: "#/work/" + encodeURIComponent(work.slug) }, work.title_ko), " › ", label] : work.title_ko);
}

export function readerControls(root, rows, flow) {
  const groups = paragraphGroups(rows);
  const positions = new Map();
  let line = 0;
  groups.forEach((g, i) => g.rows.forEach(r => positions.set(r.ref, { index: i, line: ++line })));
  const link = flow ? paragraphLink : rowLink;
  const slug = root.dataset.slug;
  const meter = h("progress", { max: Math.max(1, rows.length), "aria-label": "작품 내 현재 위치" });
  const label = h("span");
  const move = delta => {
    const ref = groups[(active?.index ?? 0) + delta]?.rows[0]?.ref;
    if (!ref) return;
    const href = link(slug, ref);
    if (location.hash === href) root.querySelector(".target")?.scrollIntoView();
    else location.hash = href;
  };
  const prev = h("button", { type: "button", onclick: () => move(-1), title: "Alt + ↑" }, "이전 문단");
  const next = h("button", { type: "button", onclick: () => move(1), title: "Alt + ↓" }, "다음 문단");
  const choice = h("select", { "aria-label": "본문 표시 방식" },
    h("option", { value: "both" }, "원문+번역"),
    h("option", { value: "source" }, "원문만"),
    h("option", { value: "translation" }, "번역만"));
  let mode = flow ? "translation" : "both";
  try { mode = sessionStorage.getItem(modeKey(flow)) || mode; } catch { /* 기본값 */ }
  choice.value = ["both","source","translation"].includes(mode) ? mode : "both";
  root.dataset.mode = choice.value;
  choice.onchange = () => {
    if (choice.value === "source" && root.querySelector(".translation form")) {
      choice.value = root.dataset.mode;
      return toast("편집을 마친 뒤 번역을 숨길 수 있습니다.");
    }
    const element = active?.element;
    const top = element?.getBoundingClientRect().top;
    root.dataset.mode = choice.value;
    if (element && top < innerHeight) window.scrollBy(0, element.getBoundingClientRect().top - top);
    try { sessionStorage.setItem(modeKey(flow), choice.value); } catch { /* 현재 화면만 적용 */ }
  };
  const bar = h("div", { class: "reader-step" }, prev, choice, next, previousLink(), label, meter);
  bar.start = () => {
    const nodes = [...root.querySelectorAll(flow ? ":scope > section[data-ref]" : ":scope > article[data-ref]")];
    if (!nodes.length) return;
    const controller = new AbortController();
    const signal = controller.signal;
    watchConcepts(root, signal);
    stop = () => controller.abort();
    let scheduled = false;
    function update() {
      scheduled = false;
      if (!root.isConnected || signal.aborted) return;
      if (window.scrollY === 0 && active?.root === root) return;
      const edge = Math.min(innerHeight / 2, Math.max(0, bar.getBoundingClientRect().bottom) + 8);
      let lo = 0, hi = nodes.length - 1;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (nodes[mid].getBoundingClientRect().bottom <= edge) lo = mid + 1;
        else hi = mid;
      }
      const target = root.querySelector(".target");
      const rect = target?.getBoundingClientRect();
      const element = rect && rect.top < innerHeight && rect.bottom > edge ? target : nodes[lo];
      const ref = element.dataset.anchorRef || element.dataset.ref;
      const pos = positions.get(ref);
      if (!pos) return;
      active = { root, ref, element, index: pos.index, location: link(slug, ref) };
      if (meter.value === pos.line) return;
      prev.disabled = !pos.index;
      next.disabled = pos.index === groups.length - 1;
      meter.value = pos.line;
      label.textContent = refLabel(ref) + " · " + Math.floor(pos.line / rows.length * 100) + "%";
      meter.title = pos.line + " / " + rows.length + "줄 · 현재 위치";
    }
    function request() {
      if (!scheduled) { scheduled = true; requestAnimationFrame(update); }
    }
    window.addEventListener("scroll", request, { passive: true, signal });
    window.addEventListener("resize", request, { signal });
    document.addEventListener("keydown", e => {
      if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.target.closest("input,textarea,select,dialog,[contenteditable]") ||
          document.querySelector("dialog[open]") || !["ArrowUp","ArrowDown"].includes(e.key)) return;
      e.preventDefault();
      move(e.key === "ArrowDown" ? 1 : -1);
    }, { signal });
    update();
  };
  return bar;
}

export function mountReader() {
  stop?.();
  active = null;
  document.querySelector(".reader-step")?.start();
}
