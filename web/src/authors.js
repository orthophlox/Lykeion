import { h } from "./dom.js";
import { listWorks } from "./data.js";
import { authorKey, periodOf } from "./term-results.js";

// 개관, 핵심어, 관련 인물. 전승과 저자 귀속이 불확실하면 단정하지 않는다.
const authors = {
  plato: ["아테네에서 아카데메이아를 세웠다. 소크라테스를 주요 화자로 삼아 정의와 앎을 탐구했고 아리스토텔레스를 가르쳤다.", "ἰδέα ψυχή δικαιοσύνη", "aristoteles xenophon proclus"],
  aristoteles: ["스타게이라 출신으로 플라톤의 아카데메이아에서 공부하고 아테네의 뤼케이온에서 가르쳤다. 논리학과 자연학에 걸친 저술은 고대 후기 주석 전통의 중심이 됐다.", "οὐσία ἐνέργεια δύναμις", "plato theophrastus alexander"],
  xenophon: ["아테네 출신 군인이자 저술가로, 원정 경험과 소크라테스에 대한 기억을 기록했다.", "ἀρετή οἶκος", "plato"],
  theophrastus: ["레스보스 출신으로 아리스토텔레스의 뒤를 이어 소요학파를 이끌었고 식물학과 성격론을 연구했다.", "φύσις ἦθος", "aristoteles"],
  epictetus: ["노예 신분에서 해방된 뒤 니코폴리스에서 가르쳤다. 제자 아리아노스가 강의를 기록했다.", "προαίρεσις ἐλευθερία", "plato"],
  augustinus: ["북아프리카 히포의 주교로 활동했다. 플라톤주의의 영향을 받아 기억과 시간, 의지의 문제를 다뤘다.", "memoria tempus voluntas", "plato boethius"],
  boethius: ["로마의 정치가이자 철학자였다. 그리스 논리학을 라틴어권에 전했고 투옥 중에 『철학의 위안』을 썼다.", "fortuna providentia", "aristoteles porphyrius"],
  alexander: ["아프로디시아스 출신으로 아테네에서 소요학파 철학을 가르쳤다. 아리스토텔레스의 영혼론과 인과론을 해석했다.", "νοῦς εἱμαρμένη", "aristoteles themistius"],
  porphyrius: ["티로스 출신으로 로마에서 플로티노스에게 배웠다. 『입문』을 통해 범주론 해석에 영향을 주었다.", "γένος εἶδος", "aristoteles boethius"],
  proclus: ["아테네에서 플라톤 학파를 이끌었다. 쉬리아노스에게 배워 플라톤 대화편의 주석과 형이상학 체계를 발전시켰다.", "ἕν ψυχή", "syrianus plato"],
  plutarchus: ["카이로네이아 출신으로 델포이의 사제를 지냈다. 전기와 윤리적 논설을 통해 인물의 성품을 탐구했다.", "ἦθος ἀρετή", "plato"],
  diogenes: ["디오게네스 라에르티오스의 생애는 확실하지 않다. 철학자들의 생애와 학설을 편찬해 여러 학파의 기록을 전했다.", "φιλοσοφία βίος", "plato aristoteles"],
  philoponus: ["알렉산드리아에서 암모니오스에게 배웠다. 아리스토텔레스의 운동론과 세계 영원설을 비판했다.", "κίνησις χρόνος", "ammonius aristoteles simplicius"],
  simplicius: ["킬리키아 출신으로 아테네에서 활동했다. 아리스토텔레스 주석에 소크라테스 이전 사상가들의 단편을 보존했다.", "φύσις κίνησις", "aristoteles philoponus"],
  ammonius: ["헤르메이아스의 아들로 아테네에서 프로클로스에게 배웠고 알렉산드리아에서 논리학을 가르쳤다.", "λόγος κατηγορία", "proclus philoponus"],
  syrianus: ["아테네에서 프로클로스를 가르쳤고 아리스토텔레스의 플라톤 비판을 검토했다.", "ἀρχή ἀριθμός", "proclus aristoteles"],
  themistius: ["콘스탄티노폴리스의 연설가이자 정치가로 활동하며 아리스토텔레스의 저술을 풀어 썼다.", "ψυχή νοῦς", "alexander aristoteles"],
  albinus: ["플라톤 대화편의 독서 순서를 논한 중기 플라톤주의자다. 전승된 일부 저작의 귀속에는 논쟁이 있다.", "διάλογος φιλοσοφία", "plato"],
  olympiodorus: ["알렉산드리아에서 플라톤과 아리스토텔레스의 저술을 강의했다.", "ψυχή ἀρετή", "plato aristoteles"],
  asclepius: ["트랄레스 출신으로 암모니오스의 강의를 바탕으로 아리스토텔레스 주석을 남겼다.", "οὐσία ἀρχή", "ammonius aristoteles"],
  dexippus: ["이암블리코스의 제자로 전해지며 아리스토텔레스의 범주론을 문답 형식으로 해설했다.", "κατηγορία οὐσία", "aristoteles porphyrius"],
  elias: ["고대 후기 알렉산드리아 철학 교육 전통에 속하는 주석가로, 생애와 일부 저작의 귀속은 불확실하다.", "φιλοσοφία γένος", "porphyrius"],
  stephanus: ["알렉산드리아와 콘스탄티노폴리스의 학문 전통에 걸쳐 활동한 것으로 전해진다. 일부 주석의 귀속은 논쟁적이다.", "λόγος ψυχή", "aristoteles"],
  eustratius: ["니카이아의 대주교로 아리스토텔레스의 윤리학과 논리학 주석을 남겼다.", "ἀρετή ἐπιστήμη", "aristoteles"],
  sophonias: ["비잔틴 시대에 활동한 주석가로 아리스토텔레스 저술을 바꾸어 설명하는 작업을 했다.", "ψυχή", "aristoteles"],
};

export async function authorView(key) {
  const catalog = new Map();
  for (const w of await listWorks()) {
    const id = authorKey(w.slug);
    if (!catalog.has(id)) catalog.set(id, []);
    catalog.get(id).push(w);
  }
  const link = id => h("a", { href: "#/author/" + encodeURIComponent(id) }, catalog.get(id)[0].author_ko);
  const works = catalog.get(key);
  if (!works) return [h("h1", {}, "저자별 작품"), h("ul", {class:"author-index"}, [...catalog].map(([id, books]) =>
    h("li", {}, link(id), h("small",{},books.length + "편"))))];
  const [bio, terms, related] = authors[key] ?? [];
  const peers = related?.split(" ").filter(id => catalog.has(id)) ?? [];
  return [h("a", { href: "#/author" }, "전체 저자"), h("h1", {}, works[0].author_ko),
    h("p", { class: "lead" }, works[0].author + " · " + periodOf(works[0].slug)),
    bio && h("p", {}, bio),
    terms && h("div", { class: "links" }, h("strong", {}, "주요 개념 용례"), terms.split(" ").map(t =>
      h("a", { href: "#/terms/" + encodeURIComponent(t) }, t))),
    peers.length > 0 && h("div", { class: "links" }, h("strong", {}, "관련 저자"), peers.map(link)),
    h("h2", {}, "수록 작품 · " + works.length + "편"),
    h("ul", {class:"author-books"}, works.map(w => h("li", {class:"book-entry"}, h("a", { href: "#/work/" + encodeURIComponent(w.slug) }, w.title_ko), h("i",{lang:w.lang},w.title))))];
}
