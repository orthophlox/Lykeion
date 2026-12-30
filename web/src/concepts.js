import { h, rowLink } from "./dom.js";
import { fold } from "./original-index.js";

const titles = {
  apology: ["plato-apologia-socratis", "소크라테스의 변명"],
  meno: ["plato-meno", "메논"], phaedo: ["plato-phaedo", "파이돈"],
  laches: ["plato-laches", "라케스"], crito: ["plato-crito", "크리톤"],
  euthyphro: ["plato-euthyphro", "에우튀프론"], republic: ["plato-res-publica", "국가"],
  boethius: ["boethius-de-consolatione-philosophiae", "철학의 위안"],
  augustine: ["augustinus-confessiones", "고백록"],
};

// 네 번째 값은 원문이 바뀌었을 때 연결을 재검토하기 위한 대조 어구다.
const entries = [
  ["virtue", "덕·탁월함", "ἀρετή", "어떤 존재나 역할이 제 기능을 잘 수행하게 하는 성질. 사람의 훌륭함을 가르칠 수 있는지는 별도의 문제다.", [
    ["apology", "18a#1", "재판관과 연설가에게 요구되는 탁월함", "δικαστοῦ"],
    ["meno", "70a#1", "덕은 가르칠 수 있는가", "διδακτὸν"],
    ["phaedo", "69b#1", "분별에서 분리된 덕에 대한 의문", "φρονήσεως"]]],
  ["courage", "용기", "ἀνδρεία", "위험과 두려움에 어떻게 대응해야 하는지를 묻는 덕. 사례를 나열하는 것과 공통된 본질을 설명하는 일은 구별된다.", [
    ["meno", "74a#5", "여러 덕 가운데 하나로 제시되는 용기", "ἀνδρεία"],
    ["laches", "190e#1", "용기 자체의 정의를 요구하는 질문", "ἀνδρεία"],
    ["phaedo", "68c#3", "죽음을 대하는 철학자의 용기", "ἀνδρεία"]]],
  ["soul", "영혼", "ψυχή", "삶과 인식의 주체. 영혼을 더 낫게 돌보는 일과 몸에서 분리될 수 있는지는 서로 다른 질문이다.", [
    ["apology", "29c#2", "영혼을 가장 좋은 상태로 돌볼 책임", "ψυχῆς"],
    ["laches", "185e#1", "젊은이의 영혼을 위한 교육", "ψυχῆς"],
    ["phaedo", "64c#4", "죽음을 영혼과 몸의 분리로 보는 견해", "σώματος"]]],
  ["knowledge", "지식", "ἐπιστήμη", "옳은 판단을 넘어 그 이유를 설명하고 안정적으로 유지할 수 있는 앎을 가리키는 말.", [
    ["meno", "98a#4", "지식과 옳은 의견을 구별하는 결속", "ὀρθῆς δόξης"],
    ["phaedo", "73c#4", "어떤 방식으로 지식을 얻을 때 상기라고 하는가", "ἐπιστήμη"]]],
  ["recollection", "상기와 기억", "ἀνάμνησις · memoria", "플라톤의 상기는 배움을 이미 알던 것의 회복으로 설명하는 가설이다. 아우구스티누스의 기억 공간과 비교해 볼 수 있다.", [
    ["meno", "81d#1", "탐구와 배움은 상기라는 주장", "ἀνάμνησις"],
    ["phaedo", "73b#2", "배움과 상기의 관계를 다시 묻는 대화", "ἀνάμνησίς"],
    ["augustine", "10.12#1", "기억의 들판과 넓은 궁전", "praetoria memoriae"]]],
  ["justice", "정의와 부정의", "δίκαιος · ἀδικέω", "행위의 옳고 그름을 판단하는 기준. 피해를 입었다는 사실이 보복을 정당화하는지도 쟁점이다.", [
    ["crito", "49b#7", "부당한 일을 당해도 부정의로 갚지 말아야 한다는 논변", "ἀνταδικεῖν"],
    ["euthyphro", "12d#1", "정의로운 것의 범위와 경건한 것의 범위", "δίκαιον"]]],
  ["piety", "경건", "ὅσιος", "신과 인간에 대한 의무에서 마땅한 것을 나타내는 말. 모든 경건한 행위에 공통되는 기준을 묻는다.", [
    ["euthyphro", "5d#1", "경건한 행위에 공통된 형식", "ὅσιον"],
    ["crito", "51c#1", "부모와 조국에 대한 폭력의 부당함", "ὅσιον"]]],
  ["wisdom", "지혜", "σοφία · sapientia", "잘 알고 판단하는 능력. 인간이 지혜롭다고 불리는 이유와 신에게 귀속되는 지혜의 차이를 비교한다.", [
    ["apology", "20d#5", "소크라테스가 자신의 평판을 설명하는 대목", "σοφίαν"],
    ["meno", "74a#5", "덕의 한 종류로 열거되는 지혜", "σοφία"],
    ["augustine", "1.1#1", "헤아릴 수 없는 신의 지혜", "sapientiae"]]],
  ["rule", "철학과 통치", "φιλόσοφος · sapientia", "철학적 앎과 정치권력이 같은 사람에게 결합해야 한다는 주장. 보에티우스는 플라톤을 명시해 이 주장을 다시 서술한다.", [
    ["republic", "473c#9", "철학자가 통치하거나 통치자가 철학해야 한다는 조건", "φιλόσοφοι"],
    ["boethius", "1.M4#11", "플라톤의 통치론을 라틴어로 재진술", "Platonis ore"]]],
];

export const concepts = entries.map(([id, name, terms, description, lines]) => ({
  id, name, terms, description, links: lines.map(([key, ref, note, phrase]) => ({
    slug: titles[key][0], title: titles[key][1], ref, note, phrase,
  })),
}));
const address = item => "#/concepts/" + item.id;
const citation = link => h("a", { href: rowLink(link.slug, link.ref) }, link.title + " " + link.ref.replace("#", "·"));
const relation = item => item.id === "rule" ? "명시적 인용·재진술" : "주제 비교";

export function conceptView(id) {
  const input = h("input", { type: "search", placeholder: "예: 지혜, σοφία, memoria", "aria-label": "철학 개념 검색" });
  const results = h("div");
  const count = h("p", { role: "status" });
  function draw() {
    const query = fold(input.value);
    const matches = concepts.filter(c => id ? c.id === id : fold([c.name, c.terms, c.description,
      ...c.links.map(l => l.title + " " + l.note)].join(" ")).includes(query));
    count.textContent = matches.length + "개 개념";
    results.replaceChildren(...matches.map(item => h("section", { class: "dash-section" },
      h("h2", {}, h("a", { href: address(item) }, item.name)), h("p", {}, item.description),
      h("div", { class: "links" }, item.terms.split(" · ").map(term =>
        h("a", { href: "#/terms/" + encodeURIComponent(term) }, term + " 용례"))),
      h("h3", {}, relation(item)), h("ul", {}, item.links.map(link => h("li", {}, citation(link), " · ", link.note))))));
  }
  input.addEventListener("input", draw);
  draw();
  return [h("h1", {}, "철학 개념 사전"), h("p", {}, "선별한 구절을 함께 읽기 위한 해설입니다. 주제 비교는 직접 인용을 뜻하지 않습니다."),
    id ? h("a", { href: "#/concepts" }, "전체 개념") : input, count, results];
}

export function crossReferences(slug, row) {
  const here = l => l.slug === slug && l.ref === row.ref;
  const items = concepts.filter(c => c.links.some(here));
  if (!items.length) return null;
  return h("details", { class: "no-print" }, h("summary", {}, "관련 원전 · " + items.map(c => c.name).join(", ")),
    items.map(c => h("div", {}, h("a", { href: address(c) }, c.name), " · " + relation(c),
      h("ul", {}, c.links.filter(l => !here(l)).map(l => h("li", {}, citation(l), " · ", l.note))))));
}
