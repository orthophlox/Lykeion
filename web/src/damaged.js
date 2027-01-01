// 손상된 원문 목록: #/damaged (작품별 수) · #/damaged/<작품>[/<쪽>] (줄 목록).
import { DAMAGE } from "./damage.js";
import { damagedRows, listWorks } from "./data.js";
import { h, refLabel, rowLink } from "./dom.js";

const PER_PAGE = 200;

export async function damagedView(slug, page) {
  const [works, catalog] = await Promise.all([damagedRows(), listWorks()]);
  const title = new Map(catalog.map((w) => [w.slug, `${w.author_ko}, ${w.title_ko}`]));
  const head = [h("h1", {}, "손상된 원문"),
    h("p", { class: "notes" }, "원문 파일의 표시(†, 빠진 곳, 깨진 글자)와 초벌 번역의 주를 기계로 골라낸 목록입니다. 빠뜨리거나 잘못 잡은 줄이 있을 수 있습니다.")];
  const work = slug && works.find((w) => w.slug === slug);
  if (!work) {
    return [...head,
      slug && h("p", {}, "이 작품에는 표시된 줄이 없습니다."),
      works.length === 0 ? h("p", {}, "목록은 배포된 사이트에서 볼 수 있습니다.")
        : h("ul", { class: "recent" }, works.map((w) => h("li", {},
          h("a", { href: `#/damaged/${encodeURIComponent(w.slug)}` }, title.get(w.slug) ?? w.slug), ` · ${w.rows.length}줄`)))];
  }
  const pages = Math.ceil(work.rows.length / PER_PAGE);
  const now = Math.min(Math.max(1, Number(page) || 1), pages);
  const link = (n, label) => (n >= 1 && n <= pages ? h("a", { href: `#/damaged/${encodeURIComponent(slug)}/${n}` }, label) : h("span"));
  const pager = () => h("div", { class: "pager" }, link(now - 1, "← 앞"), h("span", {}, `${now} / ${pages}`), link(now + 1, "뒤 →"));
  return [...head,
    h("p", {}, h("a", { href: "#/damaged" }, "작품 목록"), ` · ${title.get(slug) ?? slug} · ${work.rows.length}줄`),
    pager(),
    h("ul", { class: "recent" }, work.rows.slice((now - 1) * PER_PAGE, now * PER_PAGE).map(([ref, kinds, text]) => h("li", {},
      h("a", { href: rowLink(slug, ref) }, refLabel(ref)), " ", kinds.map((k) => h("span", { class: "damage" }, DAMAGE[k] ?? k)),
      h("div", {}, text)))),
    pager(),
  ];
}
