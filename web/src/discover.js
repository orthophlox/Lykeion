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

export function readingPaths(works) {
  const catalog = new Map(works.map(w => [w.slug,w]));
  const paths = [
    ["소크라테스의 재판과 죽음", [
      ["plato-euthyphro","재판을 앞둔 소크라테스가 경건의 뜻을 묻습니다."],
      ["plato-apologia-socratis","법정에서 철학하는 삶을 어떻게 변호하는지 읽어 보세요."],
      ["plato-crito","부당한 판결을 받아도 법을 따라야 할까요?"],
      ["plato-phaedo","마지막 날의 대화에서 영혼과 죽음의 문제로 나아갑니다."]]],
    ["덕은 배울 수 있는가", [
      ["plato-laches","용기라는 구체적인 덕에서 시작합니다."],
      ["plato-meno","덕 일반으로 넓혀 배움과 앎의 관계를 살펴보세요."],
      ["plato-res-publica","정의로운 삶과 공동체의 교육을 함께 생각해 보세요."]]],
    ["행복과 역경", [
      ["plato-apologia-socratis","죽음 앞에서도 지키려 한 가치는 무엇일까요?"],
      ["augustinus-confessiones","삶을 회고하며 욕망과 행복의 관계를 돌아봅니다."],
      ["boethius-de-consolatione-philosophiae","운이 바뀌어도 잃지 않을 행복을 탐구합니다."]]]
  ].map(([name,steps]) => [name,steps.filter(([slug]) => catalog.has(slug))]).filter(([,steps]) => steps.length > 1);
  if (!paths.length) return null;
  const choice = h("select", {"aria-label":"추천 독서 경로"}, paths.map(([name],i) => h("option",{value:i},name)));
  const list = h("ol");
  choice.onchange = () => list.replaceChildren(...paths[choice.selectedIndex][1].map(([slug,guide]) =>
    h("li",{}, h("a",{href:"#/work/"+slug},catalog.get(slug).title_ko), " · ", guide)));
  choice.onchange();
  return h("details",{class:"reading-paths"}, h("summary",{},"추천 독서 순서"),choice,list);
}
