import { fold, matchRanges } from "./original-index.js";
import { h } from "./dom.js";
import { dictionary } from "./wiki-data.js";
import { terms, address } from "./wiki-format.js";
import { authorKey } from "./term-results.js";

const normalize = s => fold(s).normalize("NFC").replaceAll(" ", "");
// 한 글자 추가·삭제·교체와 인접 글자 순서 뒤바뀜을 같은 비용으로 본다.
export function distance(a, b) {
  let old, prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      next[j] = Math.min(prev[j] + 1, next[j-1] + 1, prev[j-1] + Number(a[i-1] !== b[j-1]));
      if (i > 1 && j > 1 && a[i-1] === b[j-2] && a[i-2] === b[j-1]) next[j] = Math.min(next[j], old[j-2]+1);
    }
    old = prev;
    prev = next;
  }
  return prev[b.length];
}

export function marked(text, query) {
  const nodes = [];
  let from = 0;
  for (const [start, end] of matchRanges(text, query, true)) {
    nodes.push(text.slice(from, start), h("mark", {}, text.slice(start, end)));
    from = end;
  }
  return [...nodes, text.slice(from)];
}

export function suggestions(input, works, searchLink, initial = false) {
  const options = new Map();
  function add(type, label, href, aliases) {
    if (options.has(href)) return;
    const names = [...new Set([label, ...aliases].filter(Boolean))];
    options.set(href, { type, label, href, names, keys: names.map(normalize) });
  }
  for (const w of works) {
    add("저자", w.author_ko, "#/author/" + encodeURIComponent(authorKey(w.slug)), [w.author]);
    add("작품", w.title_ko, "#/work/" + encodeURIComponent(w.slug), [w.title]);
  }
  const box = h("ul", { class: "suggest hint-list", hidden: true, "aria-label": "추천 검색어" });
  let loaded = false;
  function draw(typosOnly = false) {
    const q = input.value.trim();
    const key = normalize(q);
    box.replaceChildren();
    box.hidden = true;
    if (!key || key.length > 80) return;
    const direct = [], close = [];
    for (const item of options.values()) {
      const i = item.keys.findIndex(s => s.includes(key));
      if (i >= 0) direct.push({ ...item, score: item.keys[i] === key ? 0 : item.keys[i].startsWith(key) ? 1 : 2, i });
      else if (key.length >= 3) {
        const max = key.length >= 7 ? 2 : 1;
        for (const [i, s] of item.keys.entries()) {
          if (Math.abs(s.length - key.length) > max) continue;
          const score = distance(key, s);
          if (score <= max) { close.push({ ...item, score, i }); break; }
        }
      }
    }
    if (typosOnly && direct.length) return;
    const choices = (direct.length ? direct : close).sort((a,b) => a.score - b.score).slice(0, 6);
    for (const item of choices) {
      const name = item.names[item.i];
      box.append(h("li", {}, h("a", { href: direct.length ? item.href : searchLink(name) },
        h("span", {}, direct.length ? marked(name, q) : "혹시 ‘" + name + "’인가요?"),
        h("small", {}, item.type + (item.i ? " · " + item.label : "")))));
    }
    box.hidden = !choices.length;
    if (!loaded && !typosOnly) {
      loaded = true;
      dictionary().then(({ pages }) => {
        for (const p of pages) add("개념", p.name, address(p), terms(p));
        if (input.isConnected && document.activeElement === input) draw();
      }).catch(() => {});
    }
  }
  if (initial) draw(true);
  const dismiss = () => setTimeout(() => {
    if (document.activeElement !== input && !box.contains(document.activeElement)) box.hidden = true;
  }, 0);
  input.addEventListener("blur", dismiss);
  box.addEventListener("focusout", dismiss);
  input.addEventListener("input", () => draw());
  input.addEventListener("focus", () => draw());
  input.addEventListener("keydown", e => {
    if (e.isComposing) return;
    if (e.key === "Escape") box.hidden = true;
    if (e.key === "ArrowDown" && !box.hidden) { e.preventDefault(); box.querySelector("a")?.focus(); }
  });
  box.onkeydown = e => {
    if (e.key === "Escape") { input.focus(); box.hidden = true; }
    if (["ArrowUp", "ArrowDown"].includes(e.key)) {
      e.preventDefault();
      const row = e.target.closest("li");
      const to = e.key === "ArrowUp" ? row.previousElementSibling : row.nextElementSibling;
      (to?.querySelector("a") ?? input).focus();
    }
  };
  return box;
}

export function highlightPassage(element, query, original) {
  if (!element) return;
  const ranges = matchRanges(element.textContent, query, original);
  if (!ranges.length) return;
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  const nodes = [];
  let offset = 0;
  while (walker.nextNode()) {
    const node = walker.currentNode;
    nodes.push({ node, offset });
    offset += node.length;
  }
  for (const { node, offset } of nodes) {
    for (let i = ranges.length - 1; i >= 0; i--) {
      const [a,b] = ranges[i];
      if (b <= offset) break;
      if (a >= offset + node.length) continue;
      const part = node.splitText(Math.max(0, a - offset));
      const length = b - Math.max(offset, a);
      if (length < part.length) part.splitText(length);
      part.replaceWith(h("mark", {}, part.data));
    }
  }
}
