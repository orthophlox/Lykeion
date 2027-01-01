import { h, rowLink, refLabel } from "./dom.js";
import { state } from "./state.js";

const states = [["want", "읽고 싶어요"], ["reading", "읽는 중"], ["done", "완독"]];
const owner = () => state.user?.id ?? "guest";
const key = slug => "exarchivo.shelf.v1." + owner() + "." + slug;
const options = () => states.map(([value, label]) => h("option", { value }, label));

export function readingState(book, refresh) {
  const user = owner();
  const select = h("select", { "aria-label": book.title_ko + " 독서 상태" },
    h("option", { value: "" }, "서재에 없음"), options());
  const message = h("small", { "aria-live": "polite" });
  try { select.value = localStorage.getItem(key(book.slug)) || ""; }
  catch { select.disabled = true; message.textContent = "브라우저 저장소를 사용할 수 없습니다."; }
  let saved = select.value;
  select.onchange = () => {
    if (owner() !== user) { select.value = saved; return; }
    try {
      if (select.value) localStorage.setItem(key(book.slug), select.value);
      else localStorage.removeItem(key(book.slug));
      saved = select.value;
    } catch { select.value = saved; message.textContent = "저장할 수 없습니다."; return; }
    message.textContent = saved ? "이 브라우저에 저장했습니다." : "서재에서 뺐습니다.";
    refresh?.();
  };
  return h("div", { class: "shelf-control" }, select, message);
}

export function bookshelf(works, places) {
  const user = owner();
  const query = h("input", { type: "search", "aria-label": "내 서재 검색", placeholder: "작품명·저자 검색" });
  const filter = h("select", { "aria-label": "독서 상태 필터" }, h("option", { value: "" }, "서재 전체"), options());
  const count = h("div", { "aria-live": "polite" });
  const list = h("div");
  const section = h("section", { class: "my-shelf" }, h("h2", {}, "독서 목록"),
    h("p", { class: "notes" }, "작품 개요에서 독서 상태를 선택하세요. 상태는 이 브라우저에만 저장되며 로그인 전후의 목록은 별개입니다."),
    h("div", { class: "shelf-control" }, filter, query), count, list);
  function draw() {
    if (user !== owner()) return;
    const needle = query.value.trim().toLowerCase();
    const books = [];
    try {
      for (const w of works) {
        const status = localStorage.getItem(key(w.slug));
        if (states.some(([id]) => id === status)) books.push({ w, status });
      }
    } catch { count.textContent = "독서 목록을 읽지 못했습니다."; return; }
    count.textContent = states.map(([id, label]) => label + " " + books.filter(b => b.status === id).length + "편").join(" · ");
    list.replaceChildren();
    for (const { w, status } of books) {
      if (filter.value && filter.value !== status) continue;
      if (![w.title_ko, w.author_ko, w.title, w.author].join(" ").toLowerCase().includes(needle)) continue;
      const place = places.find(p => p.slug === w.slug);
      const id = encodeURIComponent(w.slug);
      list.append(h("div", { class: "shelf-book" },
        h("div", {}, h("a", { href: "#/work/" + id }, w.title_ko), " · ", w.author_ko,
          h("div", {}, h("a", { href: place ? rowLink(w.slug, place.ref) : "#/read/" + id },
            place ? "이어서 읽기 " + refLabel(place.ref) : "읽기 시작"))),
        readingState(w, draw)));
    }
    if (!list.childElementCount) list.append(h("p", {}, books.length ? "조건에 맞는 작품이 없습니다." : "아직 담은 작품이 없습니다. ",
      h("a", { href: "#/" }, "작품 둘러보기")));
  }
  query.oninput = filter.onchange = draw;
  draw();
  return section;
}

export function noteList() {
  const section = h("details", {});
  try {
    const notes = JSON.parse(localStorage.getItem("lykeion.notes.v1." + owner()) || "[]");
    const input = h("input", { type: "search", "aria-label": "서재 메모 검색", placeholder: "작품·메모·단어·모음" });
    const list = h("div");
    const rows = notes.map(n => {
      if (!/^[a-z0-9-]+$/.test(n.slug) || typeof n.ref !== "string" || typeof n.note !== "string") throw Error();
      return h("div", { class: "shelf-note" }, h("a", { href: rowLink(n.slug, n.ref) }, n.title + " " + refLabel(n.ref)),
        h("small", {}, [n.group, n.word].filter(Boolean).join(" · ")), h("p", {}, n.note));
    });
    const empty = h("p", {}, "조건에 맞는 메모가 없습니다.");
    input.oninput = () => {
      for (const row of rows) row.hidden = !row.textContent.toLowerCase().includes(input.value.trim().toLowerCase());
      empty.hidden = rows.some(row => !row.hidden);
    };
    list.append(...rows);
    empty.hidden = true;
    section.append(h("summary", {}, "이 브라우저의 연구 메모 · " + rows.length + "개"),
      ...(rows.length ? [input, list, empty] : [h("p", {}, "작품 본문의 연구 도구에서 메모를 남겨 보세요.")]));
  } catch { return h("p", {}, "연구 메모를 읽지 못했습니다."); }
  return section;
}
