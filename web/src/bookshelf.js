import { journal } from "./journal.js";
import { db } from "./data.js";
import { h, rowLink, refLabel } from "./dom.js";
import { state } from "./state.js";

const states = [["want", "읽고 싶어요"], ["reading", "읽는 중"], ["done", "완독"]];
const owner = () => state.user?.id ?? "guest";
const key = slug => "exarchivo.shelf.v1." + owner() + "." + slug;
const options = () => states.map(([value, label]) => h("option", { value }, label));

function syncView(works, render) {
  const user = owner();
  const online = Boolean(db && state.user);
  const message = h("small", { "aria-live": "polite" });
  const content = h("div");
  const retry = h("button", { type: "button", hidden: !online, onclick: () => update() }, "동기화");
  const view = h("div", {}, content, h("div", { class: "shelf-control" }, retry, message));
  let records = {}, busy = false;

  function local() {
    const rows = {};
    for (const { slug } of works) {
      const value = localStorage.getItem(key(slug));
      if (states.some(([id]) => value === id)) rows[slug] = value;
    }
    return rows;
  }

  function control(book) {
    const slug = book.slug;
    const select = h("select", { "aria-label": book.title_ko + " 독서 상태" },
      h("option", { value: "" }, "서재에 없음"), options());
    const saved = records[slug];
    select.value = saved?.status ?? "";
    select.onchange = () => {
      const next = select.value;
      select.value = saved?.status ?? "";
      update(slug, next, saved?.version ?? 0);
    };
    return select;
  }

  async function update(slug, status, version) {
    if (busy || user !== owner()) return;
    busy = retry.disabled = true;
    content.inert = true;
    message.textContent = slug ? "저장 중…" : "목록을 불러오는 중…";
    try {
      let notice = "";
      if (online) {
        let seed = {};
        try { seed = local(); } catch { /* 브라우저 저장소가 없어도 서버 목록은 이용한다. */ }
        const rpc = args => db.rpc("sync_shelf", { p_user: user, ...args }).abortSignal(AbortSignal.timeout(15000));
        let result = await rpc(slug ? { p_slug: slug, p_status: status, p_base: version } : { p_seed: seed });
        if (user !== owner()) return;
        if (result.error?.message === "shelf_conflict") {
          result = await rpc({});
          notice = "다른 기기에서 변경한 상태를 불러왔습니다. 변경하려면 다시 선택하세요.";
        }
        if (user !== owner()) return;
        if (result.error || !result.data || typeof result.data !== "object") throw Error();
        records = result.data;
        if (!slug) {
          try {
            for (const [id, value] of Object.entries(seed)) {
              if (records[id] && localStorage.getItem(key(id)) === value) localStorage.removeItem(key(id));
            }
          } catch { /* 이전 목록을 다시 보내도 서버의 상태가 우선한다. */ }
        }
        notice ||= slug ? "계정에 저장했습니다." : "계정과 동기화했습니다.";
      } else {
        if (slug) {
          if (status) localStorage.setItem(key(slug), status);
          else localStorage.removeItem(key(slug));
        }
        records = Object.fromEntries(Object.entries(local()).map(([id, status]) => [id, { status }]));
        notice = "로그인 전 목록은 이 브라우저에만 저장됩니다.";
      }
      render(content, control, records);
      message.textContent = notice;
    } catch {
      message.textContent = online ? "동기화를 확인하지 못했습니다. 동기화 버튼으로 다시 확인하세요." : "브라우저 저장소를 사용할 수 없습니다.";
    } finally {
      busy = retry.disabled = false;
      content.inert = false;
    }
  }
  update();
  return view;
}

export function readingState(book) {
  return syncView([book], (content, control) => content.replaceChildren(control(book)));
}

export function bookshelf(works, places) {
  const user = owner();
  const query = h("input", { type: "search", "aria-label": "내 서재 검색", placeholder: "작품명·저자 검색" });
  const filter = h("select", { "aria-label": "독서 상태 필터" }, h("option", { value: "" }, "서재 전체"), options());
  const count = h("div", { "aria-live": "polite" });
  const list = h("div");
  const section = h("section", { class: "my-shelf" }, h("h2", {}, "독서 목록"),
    h("p", { class: "notes" }, "작품 개요에서 독서 상태를 선택하세요. 로그인하면 같은 계정의 기기에서 목록을 공유합니다. 로그인 전 목록은 별개입니다."),
    h("div", { class: "shelf-control" }, filter, query), count, list);
  return [journal(works), syncView(works, (content, control, records) => {
    function draw() {
      if (user !== owner()) return;
      const needle = query.value.trim().toLowerCase();
      const books = works.map(w => ({ w, status: records[w.slug]?.status })).filter(b => b.status);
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
          control(w)));
      }
      if (!list.childElementCount) list.append(h("p", {}, books.length ? "조건에 맞는 작품이 없습니다." : "아직 담은 작품이 없습니다. ",
        h("a", { href: "#/" }, "작품 둘러보기")));
    }
    query.oninput = filter.onchange = draw;
    draw();
    if (!content.contains(section)) content.replaceChildren(section);
  })];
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

export function wordReview() {
  const user = owner();
  if (user === "guest") return null;
  const key = "lykeion.notes.v1." + user;
  const body = h("div", { class: "word-review", "aria-live": "polite" });
  const title = h("summary");
  const panel = h("details", {}, title, body);
  const button = (name, onclick) => h("button", { type: "button", onclick }, name);
  function draw() {
    if (owner() !== user) return;
    try {
      const list = JSON.parse(localStorage.getItem(key) || "[]");
      const words = list.filter(n => n.word);
      const due = words.filter(n => !n.due || n.due <= Date.now()).sort((a,b) => (a.due || 0) - (b.due || 0));
      title.textContent = "이 기기 단어장 · " + words.length + "개 · 복습 " + due.length + "개";
      const card = due[0];
      if (!card) {
        body.textContent = words.length ? "다음 복습일 · " + new Date(Math.min(...words.map(n => n.due))).toLocaleDateString("ko-KR")
          : "원문에서 낱말을 누르고 ‘단어장에 추가’를 선택한 뒤 뜻을 저장하세요.";
        return;
      }
      function review(days) {
        if (user !== owner()) return;
        try {
          const entries = JSON.parse(localStorage.getItem(key) || "[]");
          const item = entries.find(e => e.id === card.id);
          if (!item || JSON.stringify(item) !== JSON.stringify(card)) return draw();
          item.days = days;
          item.due = Date.now() + days * 86400000;
          localStorage.setItem(key, JSON.stringify(entries));
          draw();
        } catch { body.textContent = "복습 결과를 저장하지 못했습니다."; }
      }
      const interval = Math.min(90, (card.days || 1) * 2);
      body.replaceChildren(h("strong", {}, card.word),
        h("p", {}, h("a", { href: rowLink(card.slug,card.ref) }, card.title + " " + refLabel(card.ref))),
        h("details", {}, h("summary", {}, "뜻 확인"), h("p", {}, card.note),
          button("내일 다시", () => review(1)), button("기억함 · " + interval + "일 뒤", () => review(interval))));
    } catch { title.textContent = "단어장을 읽지 못했습니다."; }
  }
  draw();
  return panel;
}
