// 알림: 내가 고치거나 글을 남긴 줄에 다른 사람이 한 일. 어디까지 봤는지는 이 브라우저에 적어 둔다.
import { db, listWorks, myActivity } from "./data.js";
import { h, refLabel, rowLink } from "./dom.js";
import { KINDS } from "./comments.js";
import { state, when } from "./state.js";

const LABELS = { wiki_edit: "사전 편집", wiki_approval: "사전 승인", wiki_talk: "사전 토론", revision: "수정", ...KINDS, adopted: "번역안 채택", resource: "읽을거리 댓글" };
const key = (id) => `lyceum.seen.${id}`;
const seen = (id) => Date.parse(localStorage.getItem(key(id)) ?? "") || 0;
const newer = (event, since) => Date.parse(event.at) > since;
const normalized = (value) => String(value ?? "").normalize("NFKC").toLowerCase();
const labelOf = (event) => LABELS[event.kind] ?? "기타 알림";

function setCount(n) {
  const text = n > 0 ? `(${n})` : "";
  for (const badge of document.querySelectorAll("#inbox-link .count, #inbox-count")) badge.textContent = text;
}

export async function refreshInbox() {
  const id = state.user?.id;
  if (!id) return;
  const events = await myActivity();
  if (state.user?.id !== id) return; // 로그인 계정이 바뀌었으면 이전 요청은 버린다.
  const since = seen(id);
  setCount(events.filter((event) => newer(event, since)).length);
}

export async function inboxView() {
  const id = state.user?.id;
  if (!db || !id) return [h("p", {}, "로그인하면 알림을 볼 수 있습니다.")];
  // 작품 목록이 없어도 알림 자체는 볼 수 있다.
  const [events, works] = await Promise.all([myActivity(), listWorks().catch(() => [])]);
  if (state.user?.id !== id) return [];
  const since = seen(id);
  const fresh = new Set(events.filter((event) => newer(event, since)));
  if (events.length > 0 && newer(events[0], since)) localStorage.setItem(key(id), events[0].at);
  setCount(0);
  const title = new Map(works.map((w) => [w.slug, w.title_ko]));
  const workName = (event) => event.kind.startsWith("wiki_") ? event.ref : title.get(event.work_slug) || event.work_slug;
  const query = h("input", { type: "search", "aria-label": "알림 검색", placeholder: "작품명·줄 번호·작성자·내용 검색" });
  const kind = h("select", { "aria-label": "알림 유형" },
    h("option", { value: "" }, "모든 유형"),
    Object.entries(LABELS).map(([value, label]) => h("option", { value }, label)));
  const status = h("p", { class: "notes", role: "status" });
  const empty = h("p", { class: "notes" });
  const reset = h("button", { type: "button" }, "필터 초기화");
  const items = events.map((event) => {
    const resource = event.kind === "resource";
    const wiki = event.kind.startsWith("wiki_");
    const ref = wiki ? "철학 사전" : resource ? "읽을거리" : refLabel(event.ref);
    const text = event.kind === "adopted" ? "내 번역안이 채택됐습니다" : `${event.actor}님의 ${labelOf(event)}`;
    const row = h("li", {},
      h("div", { class: "meta" }, fresh.has(event) && h("strong", {}, "새 알림"),
        h("a", { href: wiki ? "#/concepts/" + encodeURIComponent(event.work_slug) : resource ? `#/reading/${encodeURIComponent(event.work_slug)}` : rowLink(event.work_slug, event.ref) },
          `${workName(event)} · ${ref}`),
        h("span", {}, text), h("time", { datetime: event.at }, when(event.at))),
      h("p", { class: "body" }, event.body));
    const haystack = normalized([workName(event), event.work_slug, event.ref, ref, event.actor, labelOf(event), text, event.body].join(" "));
    return { event, row, haystack };
  });

  function filter() {
    const words = normalized(query.value).trim().split(/\s+/).filter(Boolean);
    let count = 0;
    for (const { event, row, haystack } of items) {
      row.hidden = Boolean(kind.value && event.kind !== kind.value) || !words.every((word) => haystack.includes(word));
      if (!row.hidden) count++;
    }
    status.textContent = `최근 알림 ${items.length}건 중 ${count}건 표시`;
    empty.hidden = count > 0;
    empty.textContent = items.length ? "조건에 맞는 알림이 없습니다." : "아직 알림이 없습니다. 고치거나 글을 남긴 줄에 다른 사람이 손대면 여기에 보입니다.";
    reset.disabled = !query.value && !kind.value;
  }
  query.addEventListener("input", filter);
  kind.addEventListener("change", filter);
  reset.addEventListener("click", () => { query.value = ""; kind.value = ""; filter(); query.focus(); });
  filter();

  return [h("h1", {}, "알림"),
    h("div", { class: "jump search" }, query, kind, reset), status, empty,
    h("ul", { class: "recent" }, items.map(({ row }) => row))];
}
