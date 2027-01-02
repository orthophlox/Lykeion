import excerpts from "./daily-lines.json";
import { concepts } from "./concepts.js";
import { h, refLabel, rowLink } from "./dom.js";

import { notes } from "./guide-notes.js";
import { panel } from "./guide-panel.js";

const themes = [
  ["좋은 삶", "훌륭하게 살려면 무엇을 알아야 할까?", ["virtue", "courage", "wisdom"]],
  ["앎과 기억", "배움은 잊었던 지식을 되찾는 일일까?", ["knowledge", "recollection", "soul"]],
  ["공동체", "우리가 옳다고 믿는 일은 언제 정당할까?", ["piety", "justice", "rule"]],
  ["영혼의 돌봄", "좋은 스승은 무엇을 길러 주어야 할까?", ["soul","virtue","knowledge"]],
  ["판단과 권력", "공동체를 이끌 사람에게 어떤 판단이 필요할까?", ["wisdom","rule","justice"]],
].map(([name,question,ids],i)=>({
  key:"theme-"+["life","learning","community","care","power"][i],name,
  body:{question,steps:ids.map(id=>({id,note:notes.get(id)[i>=3?1:0]}))}
}));

export function discover(works) {
  const available = new Set(works.map(w => w.slug));
  const items = concepts.map(c => ({ ...c, links: c.links.filter(l => available.has(l.slug) && excerpts[l.slug + "/" + l.ref]) })).filter(c => c.links.length);
  if (!items.length) return null;
  const now = new Date();
  const day = Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400000);
  const concept = items[day % items.length];
  const passage = concept.links[Math.floor(day / items.length) % concept.links.length];
  const source = l => h("a", { href: rowLink(l.slug, l.ref) }, l.title + " " + refLabel(l.ref));
  const guide = panel("주제별 독서 가이드","독서 주제",themes,
    new Map(concepts.map(c=>[c.id,c.name])),id=>{
      const c = concepts.find(c=>c.id===id);
      return c && h("div",{},h("a",{href:"#/concepts/"+id},c.name),
        h("div",{class:"links"},items.find(item=>item.id===id)?.links.map(source)));
    });
  return h("section", { class: "discover" },
    h("small", {}, "오늘의 개념과 원전"), h("h2", {}, h("a", { href: "#/concepts/" + concept.id }, concept.name), " · ", concept.terms),
    h("p", {}, concept.description), h("blockquote", { lang: passage.slug.startsWith("plato-") ? "grc" : "lat" }, excerpts[passage.slug + "/" + passage.ref]), source(passage), " · ", passage.note,
    guide);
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
      ["boethius-de-consolatione-philosophiae","2권에서 운명의 여신이 돌려 달라고 하는 것들을 적어 보세요. 3권의 참된 행복을 거쳐 5권에서는 신의 예지와 인간의 선택이 양립하는지 묻습니다."]]],
    ["복수에서 재판으로", [
      ["aeschylus-agamemnon","귀환을 환영하는 말과 카산드라의 예언을 나란히 읽어 보세요. 같은 집의 역사를 누가 이야기하나요?"],
      ["aeschylus-choephori","아버지의 복수를 명한 신탁을 어머니 앞에서 다시 떠올리는 순간, 오레스테스가 누구에게 결정을 맡기는지 보세요."],
      ["aeschylus-eumenides","복수의 여신들이 고발자가 됩니다. 표결 이후에도 아테나의 설득이 필요한 이유를 생각해 보세요."]]],
    ["분노와 평정", [
      ["epictetus-enchiridion","1절에서 내게 달린 일과 그렇지 않은 일을 두 칸에 적고, 5절의 판단에 관한 설명을 적용해 보세요."],
      ["plutarchus-de-cohibenda-ira","화를 늦추는 구체적인 방법을 하나 골라 앞서 만든 두 칸 중 어디에 들어가는지 살펴보세요."],
      ["plutarchus-de-tranquillitate-animi","평정의 문제가 일상의 선택으로 넓어집니다. 타인의 처지와 나를 비교할 때 무엇을 놓치나요?"]]],
    ["시민과 좋은 삶", [
      ["sophocles-antigone","매장을 금하는 명령에 맞서 안티고네가 내세우는 법의 근거를 찾아보세요."],
      ["plato-gorgias","설득에 성공한 사람이 정말로 원하는 것을 얻는지 폴로스와의 논쟁을 따라가 보세요."],
      ["aristoteles-ethica-nicomachea","1권에서 정치학이 여러 활동의 목적을 어떻게 묶는지 살펴보세요."],
      ["aristoteles-politica","3권에서 훌륭한 시민과 훌륭한 인간을 구분한 뒤 안티고네의 선택을 다시 판단해 보세요."]]]
  ].map(([name,steps],i)=>({
    name,key:"path-"+["trial","virtue","happiness","revenge","emotion","city"][i],
    body:{
      question:["재판을 앞둔 만남부터 죽음까지, 소크라테스가 지키려 한 원칙은 무엇일까요?",
        "용기 있는 행동 하나에서 출발해 도시 전체의 교육까지 살펴봅니다.",
        "평판과 재산, 자유를 잃은 뒤에도 좋은 삶은 가능할까요?",
        "오레스테이아 세 편을 차례로 읽으며 가족의 빚이 도시의 재판으로 옮겨 가는 과정을 따라갑니다.",
        "분노를 일으킨 사건과 그 사건에 대한 내 판단을 어떻게 구별할까요?",
        "명령을 잘 따르는 시민이 언제나 훌륭한 사람일까요?"][i],
      steps:steps.filter(([id])=>catalog.has(id)).map(([id,note])=>({id,note}))
    }
  })).filter(g=>g.body.steps.length>1);
  return panel("추천 독서 순서","추천 독서 경로",paths,
    new Map(works.map(w=>[w.slug,w.author_ko+" · "+w.title_ko])),
    id=>catalog.has(id) && h("a",{href:"#/work/"+encodeURIComponent(id)},catalog.get(id).title_ko),"reading-paths");
}
