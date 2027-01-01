// 작품별 국역본(서점 링크)과 더 읽을거리. 승인된 사용자가 추가하고 댓글을 단다.
// 기본 항목은 web/public/data/reading/<작품>.json 이며 sync.py push가 DB에 올린다.
// DB가 없거나 아직 올리지 않았으면 그 파일을 그대로 보여 준다.
import {
  addResource, addResourceComment, db, hideResource, hideResourceComment,
  listPublicWorks, listResourceComments, listResources, listWorks, readingList,
} from "./data.js";
import { h, toast } from "./dom.js";
import { resourceCitation, resourceMatches, resourceUrl } from "./resource-format.js";
import { resourceBibtex, resourceRis } from "./resource-export.js";
import { resolveResources } from "./resource-list.js";
import { explain } from "./messages.js";
import { can, state, when } from "./state.js";

export const STORES = [
  ["교보문고", "https://search.kyobobook.co.kr/search?keyword="],
  ["예스24", "https://www.yes24.com/Product/Search?domain=BOOK&query="],
  ["알라딘", "https://www.aladin.co.kr/search/wsearchresult.aspx?SearchTarget=Book&SearchWord="],
];
const GROUPS = ["주석서", "고전적 연구", "최근 연구", "기타"];

// 이용자가 넣은 주소도 오므로 https만 링크로 만든다.
const external = (label, href) => h("a", { href, target: "_blank", rel: "noopener noreferrer nofollow ugc" }, label);
const linkOf = (value) => {
  const url = resourceUrl(value);
  return url ? external(url.hostname, url.href) : null;
};

function describe(r) {
  const link = linkOf(r.url);
  if (r.kind === "further") {
    return [r.title, [r.author, r.publisher, r.year].some(Boolean) && h("small", {}, ` · ${[r.author, r.publisher, r.year].filter(Boolean).join(" · ")}`),
      r.note && h("p", { class: "notes" }, r.note), link && h("p", { class: "links" }, link)];
  }
  const query = encodeURIComponent(r.isbn || `${r.title} ${r.author ?? ""}`);
  return [h("strong", {}, r.title), ` — ${[r.author && `${r.author} 옮김`, r.publisher, r.year].filter(Boolean).join(" · ")}`,
    r.isbn && h("small", {}, ` · ISBN ${r.isbn}`), r.note && h("p", { class: "notes" }, r.note),
    h("p", { class: "links" }, STORES.map(([name, base]) => external(name, base + query)), link)];
}

const act = async (action, after) => {
  try {
    await action();
    await after();
  } catch (error) {
    alert(explain(error));
  }
};

function exportButton(format, label, filename, resources, ariaLabel = label) {
  return h("button", { type: "button", class: "talk", "aria-label": ariaLabel, onclick: () => {
    const rows = resources();
    if (!rows.length) return;
    const content = format === "ris" ? resourceRis(rows) : resourceBibtex(rows);
    const url = URL.createObjectURL(new Blob([content], { type: "text/plain;charset=utf-8" }));
    h("a", { href: url, download: `${filename}.${format}` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } }, label);
}

// 항목 하나: 설명 + 댓글 + 지우기.
function item(r, reload, stored, filename) {
  const copy = h("button", {
    type: "button", class: "talk", "aria-label": `서지 복사: ${r.title}`,
    onclick: async () => {
      const citation = resourceCitation(r);
      try {
        await navigator.clipboard.writeText(citation);
        toast("서지를 복사했습니다.");
      } catch {
        prompt("서지를 복사해서 쓰세요.", citation);
      }
    },
  }, "서지 복사");
  const li = h("li", {}, describe(r), copy, " ",
    exportButton("ris", "RIS", filename, () => [r], `RIS 내보내기: ${r.title}`), " ",
    exportButton("bib", "BibTeX", filename, () => [r], `BibTeX 내보내기: ${r.title}`));
  if (!stored || !r.id) return li;
  if (r.added_by || r.added_name) li.append(h("p", { class: "notes" }, `${r.adder?.display_name ?? r.added_name ?? "이용자"}님이 추가 · 확인되지 않은 서지`));
  let count = r.talk?.[0]?.count ?? 0;
  let box = null;
  const label = () => (count > 0 ? `댓글 ${count}` : "댓글");
  const toggle = h("button", { type: "button", class: "talk", "aria-expanded": "false" }, label());

  async function show() {
    const currentBox = box;
    if (!currentBox) return;
    const comments = await listResourceComments(r.id);
    if (box !== currentBox) return; // 닫힌 댓글 요청이 늦게 도착해도 화면을 건드리지 않는다.
    count = comments.length;
    toggle.textContent = label();
    const input = h("textarea", { rows: 2, maxlength: 2000, required: true, "aria-label": "댓글" });
    currentBox.replaceChildren(
      h("ul", { class: "recent" }, comments.map((c) => h("li", {},
        h("div", { class: "meta" }, h("strong", {}, c.author?.display_name ?? c.author_name ?? "이름 없음"), h("time", {}, when(c.created_at)),
          state.user && (state.admin || c.author_id === state.user.id)
            && h("button", { type: "button", onclick: () => { if (confirm("이 댓글을 지울까요?")) act(() => hideResourceComment(c.id), show); } }, "삭제")),
        h("p", { class: "body" }, c.body)))),
      state.user && can("resource")
        ? h("form", { onsubmit: (event) => { event.preventDefault(); act(() => addResourceComment(r.id, input.value), show); } },
          input, h("button", { type: "submit" }, "남기기"))
        : h("p", { class: "notes" }, "승인된 사용자만 쓸 수 있습니다."));
  }

  toggle.addEventListener("click", () => {
    if (box) {
      box.remove();
      box = null;
    } else {
      box = h("section", { class: "comments" });
      li.append(box);
      act(() => Promise.resolve(), show);
    }
    toggle.setAttribute("aria-expanded", String(box !== null));
  });
  li.append(toggle);
  if (state.user && (state.admin || r.added_by === state.user.id)) {
    li.append(" ", h("button", { type: "button", class: "talk", onclick: () => { if (confirm("이 항목을 목록에서 지울까요?")) act(() => hideResource(r.id), reload); } }, "삭제"));
  }
  return li;
}

// 추가 양식. 번역본과 참고 문헌은 받는 칸이 다르다.
function addForm(slug, kind, reload) {
  const field = (name, placeholder, max, extra = {}) => h("input", { name, placeholder, "aria-label": placeholder, maxlength: max, ...extra });
  const book = kind === "translation";
  const form = h("form", {
    class: "add",
    onsubmit: (event) => {
      event.preventDefault();
      const value = (name) => form.elements[name]?.value ?? "";
      act(() => addResource({
        p_work: slug, p_kind: kind, p_grp: value("grp"), p_title: value("title"), p_author: value("author"),
        p_publisher: value("publisher"), p_year: value("year"), p_isbn: value("isbn"), p_note: value("note"), p_url: value("url"),
      }), reload);
    },
  },
  !book && h("select", { name: "grp", "aria-label": "분류" }, GROUPS.map((g) => h("option", { value: g }, g))),
  field("title", book ? "서명" : "서지 (저자, 제목, 출판지, 연도)", 500, { required: true }),
  book && field("author", "옮긴이", 200, { required: true }),
  book && field("publisher", "출판사", 200),
  book && field("year", "출간 연도 (예: 2020)", 4, { pattern: "[0-9]{4}" }),
  book && field("isbn", "ISBN (서점 검색에 씁니다)", 17),
  field("note", "한 줄 설명", 500),
  field("url", "링크 (https://…)", 500, { type: "url", pattern: "https://.*" }),
  h("button", { type: "submit" }, "추가"));
  return h("details", {}, h("summary", {}, book ? "번역본 추가" : "읽을거리 추가"), form);
}

export async function readingView(slug, initialQuery = "") {
  const heading = h("h1", {}, "읽을거리");
  const body = h("div", {});
  const query = h("input", { type: "search", "aria-label": "참고문헌 검색", placeholder: "제목·저자·출판사·ISBN·메모 검색" });
  query.value = initialQuery;
  const status = h("p", { class: "notes", role: "status" });
  const sourceStatus = h("p", { class: "notes", role: "status", hidden: true });
  const empty = h("p", { class: "notes" });
  const retry = h("button", { type: "button", hidden: true, onclick: () => load() }, "참고문헌 다시 불러오기");
  let items = [];
  let loading = false;
  let incomplete = false;
  let catalog = null;
  const visibleResources = () => items.filter(({ li }) => !li.hidden).map(({ r }) => r);
  const listExports = [
    exportButton("ris", "표시된 서지 RIS", `${slug}-references`, visibleResources),
    exportButton("bib", "표시된 서지 BibTeX", `${slug}-references`, visibleResources),
  ];
  const disableExports = (disabled) => {
    for (const button of listExports) button.disabled = disabled;
  };

  async function readCatalog() {
    try {
      return { work: (await listWorks()).find(w => w.slug === slug), failed: false };
    } catch {
      // DB 전체가 응답하지 않아도 공개 작품 목록에서 제목을 확인한다.
      const work = db ? await listPublicWorks().then(works => works.find(w => w.slug === slug)).catch(() => null) : null;
      return { work, failed: true };
    }
  }

  function filter() {
    if (loading || (catalog && !catalog.failed && !catalog.work)) return;
    let visible = 0;
    for (const { r, li } of items) {
      li.hidden = !resourceMatches(r, query.value);
      if (!li.hidden) visible++;
    }
    for (const section of body.querySelectorAll(".resource-group")) {
      section.hidden = ![...section.querySelectorAll(".resource-list > li")].some((li) => !li.hidden);
    }
    status.textContent = `서지 ${items.length}개 중 ${visible}개 표시`;
    disableExports(!visible);
    empty.hidden = visible > 0;
    empty.textContent = items.length ? "검색 조건에 맞는 서지가 없습니다."
      : incomplete ? "현재 전체 서지 목록을 확인할 수 없습니다." : "아직 등록된 서지가 없습니다.";
  }

  query.addEventListener("input", filter);

  async function load() {
    if (loading) return;
    loading = true;
    retry.disabled = true;
    disableExports(true);
    body.setAttribute("aria-busy", "true");
    status.textContent = "참고문헌을 불러오는 중입니다.";
    empty.hidden = true;
    sourceStatus.hidden = true;
    body.replaceChildren();
    items = [];
    catalog = !catalog || catalog.failed ? await readCatalog() : catalog;
    heading.textContent = catalog.work ? `${catalog.work.title_ko} · 읽을거리` : `${slug} · 읽을거리`;
    if (!catalog.failed && !catalog.work) {
      heading.textContent = "읽을거리";
      status.textContent = "없는 작품입니다.";
      body.setAttribute("aria-busy", "false");
      retry.hidden = true;
      retry.disabled = false;
      loading = false;
      return;
    }
    const { rows, source, databaseFailed, fileFailed } = await resolveResources(db ? () => listResources(slug) : null, () => readingList(slug));
    const notices = [];
    if (catalog.failed) notices.push("작품 목록을 확인하지 못했습니다. 공개 작품 정보 또는 작품 식별자를 표시합니다.");
    if (databaseFailed) notices.push(rows.length
      ? "서지 데이터베이스를 불러오지 못했습니다. 기본 공개 서지(읽기 전용)를 표시합니다. 최신 추가·숨김 내역은 확인할 수 없습니다."
      : "서지 데이터베이스를 불러오지 못했습니다.");
    if (fileFailed) notices.push("기본 공개 서지 파일을 불러오지 못했습니다.");
    incomplete = databaseFailed || fileFailed || catalog.failed;
    sourceStatus.textContent = notices.join(" ");
    sourceStatus.hidden = !notices.length;
    retry.hidden = !notices.length;
    const editor = db && !incomplete && state.user && can("resource");
    const ul = (rows) => h("ul", { class: "recent resource-list" }, rows.map((r) => {
      const li = item(r, load, source === "database", `${slug}-reference-${items.length + 1}`);
      items.push({ r, li });
      return li;
    }));
    const further = rows.filter((r) => r.kind === "further");
    body.replaceChildren(
      h("h2", {}, "한국어 번역본"),
      h("p", { class: "notes" }, "서점 이름을 누르면 그 서점의 검색 결과가 열립니다. 재고와 판본은 서점에서 확인하세요. 광고나 제휴 링크가 아닙니다."),
      ul(rows.filter((r) => r.kind === "translation")),
      editor ? addForm(slug, "translation", load) : "",
      h("h2", {}, "더 읽을거리"),
      ...GROUPS.map((group) => {
        const items = further.filter((r) => r.grp === group);
        return items.length > 0 ? h("section", { class: "resource-group" }, h("h3", {}, group), ul(items)) : "";
      }),
      editor ? addForm(slug, "further", load) : h("p", { class: "notes" }, db && !incomplete ? "승인된 사용자는 항목을 추가하고 댓글을 달 수 있습니다." : ""));
    retry.disabled = false;
    body.setAttribute("aria-busy", "false");
    loading = false;
    filter();
  }

  await load();
  return [
    h("p", {}, h("a", { href: `#/w/${encodeURIComponent(slug)}` }, "← 본문")),
    heading,
    h("div", { class: "jump search" }, query, ...listExports, retry), sourceStatus, status, empty,
    body,
    h("p", { class: "notes" }, "기본 항목은 웹 검색으로 서지를 확인한 것입니다. 이용자가 추가한 항목은 확인되지 않았습니다. 목록이 전부는 아닙니다."),
  ];
}
