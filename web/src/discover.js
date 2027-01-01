import excerpts from "./daily-lines.json";
import { concepts } from "./concepts.js";
import { h, refLabel, rowLink } from "./dom.js";

const themes = [
  ["좋은 삶", "훌륭하게 살려면 무엇을 알아야 할까?", ["virtue", "courage", "wisdom"]],
  ["앎과 기억", "배움은 잊었던 지식을 되찾는 일일까?", ["knowledge", "recollection", "soul"]],
  ["공동체", "우리가 옳다고 믿는 일은 언제 정당할까?", ["piety", "justice", "rule"]],
];

export function discover(works) {
  const available = new Set(works.map(w => w.slug));
  const items = concepts.map(c => ({ ...c, links: c.links.filter(l => available.has(l.slug) && excerpts[l.slug + "/" + l.ref]) })).filter(c => c.links.length);
  if (!items.length) return null;
  const now = new Date();
  const day = Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400000);
  const concept = items[day % items.length];
  const passage = concept.links[Math.floor(day / items.length) % concept.links.length];
  const source = l => h("a", { href: rowLink(l.slug, l.ref) }, l.title + " " + refLabel(l.ref));
  const theme = h("select", { "aria-label": "독서 주제" },
    themes.map(([title], i) => h("option", { value: i }, title)));
  const path = h("div");
  function draw() {
    const [, question, ids] = themes[Number(theme.value)];
    const steps = ids.map(id => items.find(c => c.id === id)).filter(Boolean);
    path.replaceChildren(h("p", {}, question), steps.length ? h("ol", {}, steps.map(c =>
      h("li", {}, h("a", { href: "#/concepts/" + c.id }, c.name), " · ", source(c.links[0]), h("p", {}, c.links[0].note))))
      : "현재 수록된 구절이 없습니다.");
  }
  theme.onchange = draw;
  draw();
  return h("section", { class: "discover" },
    h("small", {}, "오늘의 개념과 원전"), h("h2", {}, h("a", { href: "#/concepts/" + concept.id }, concept.name), " · ", concept.terms),
    h("p", {}, concept.description), h("blockquote", { lang: passage.slug.startsWith("plato-") ? "grc" : "lat" }, excerpts[passage.slug + "/" + passage.ref]), source(passage), " · ", passage.note,
    h("details", {}, h("summary", {}, "주제별 독서 가이드"), theme, path));
}
