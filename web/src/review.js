// 검토 현황: 작품별 진행률과 검토를 기다리는 줄.
import { db, listWorks, progress, REVIEW_QUEUE_LIMIT, reviewQueue } from "./data.js";
import { h, refLabel, rowLink } from "./dom.js";
import { statusOf, when, who } from "./state.js";

const percent = (n, total) => (total ? Math.floor((n / total) * 100) : 0);

export async function reviewView() {
  const fetchQueue = (slug = "", page = 0) => reviewQueue(slug, page).then((rows) => ({ rows })).catch(() => ({ failed: true }));
  const [works, stats, queue] = await Promise.all([listWorks(), progress(), db ? fetchQueue() : { rows: [] }]);
  const by = new Map(stats.map((s) => [s.slug, s]));
  const title = new Map(works.map((w) => [w.slug, w.title_ko]));
  const bar = (label, n, total) => h("div", { class: "progress" },
    h("span", {}, `${label} ${n}/${total} (${percent(n, total)}%)`), h("progress", { max: total || 1, value: n }));
  const stat = (w) => by.get(w.slug) ?? { total: 0, translated: 0, edited: 0, reviewed: 0 };
  // 번역이 있는 작품을 사람이 고친 줄, 번역한 줄이 많은 순으로 먼저 보이고 나머지는 접어 둔다.
  const started = works.filter((w) => stat(w).translated > 0)
    .sort((a, b) => stat(b).edited - stat(a).edited || stat(b).translated - stat(a).translated);
  const empty = works.filter((w) => !(stat(w).translated > 0));
  const item = (w) => {
    const s = stat(w);
    return h("li", {}, h("a", { href: `#/w/${encodeURIComponent(w.slug)}` }, w.title_ko),
      bar("번역", s.translated, s.total), bar("사람이 수정", s.edited, s.total), bar("검토 완료", s.reviewed, s.total));
  };
  // 전체 작품과 특정 작품 모두 DB에서 읽으므로 첫 100건 밖의 작품도 조회할 수 있다.
  const work = h("select", { "aria-label": "검토 대기 작품" },
    h("option", { value: "" }, "모든 작품"),
    works.map((w) => h("option", { value: w.slug }, `${w.title_ko} · ${w.author_ko ?? w.author ?? ""}`)));
  const mode = h("select", { "aria-label": "검토 대기열 정렬" },
    h("option", { value: "oldest" }, "오래 기다린 순"),
    h("option", { value: "grouped" }, "작품별 묶기"));
  const refresh = h("button", { type: "button" }, "새로고침");
  const status = h("p", { role: "status", class: "notes" });
  const queuePanel = h("div", { class: "review-queue" });
  let current = queue;
  let page = 0;
  const prev = h("button", { type: "button", onclick: () => reload(page - 1) }, "이전 100건");
  const more = h("button", { type: "button", onclick: () => reload(page + 1) }, "다음 100건");
  const position = h("span", { "aria-live": "polite" });
  let ticket = 0;
  let loading = false;

  const list = (rows, grouped = false) => h("ul", { class: "recent" }, rows.map((r) => h("li", {},
    h("a", { href: rowLink(r.work_slug, r.ref) }, grouped ? refLabel(r.ref) : `${title.get(r.work_slug) ?? r.work_slug} ${refLabel(r.ref)}`),
    h("p", { class: "body" }, r.rev.body),
    h("div", { class: "meta" }, h("span", { class: statusOf(r.rev)[1] }, statusOf(r.rev)[0]),
      h("span", {}, who(r.rev)), h("time", {}, when(r.rev.created_at))))));

  function paint() {
    if (loading) return;
    if (!db) {
      queuePanel.replaceChildren(h("p", {}, "검토 대기열은 데이터베이스 연결 후 확인할 수 있습니다."));
      return;
    }
    prev.disabled = page === 0;
    more.disabled = !(current.rows?.length > REVIEW_QUEUE_LIMIT);
    position.textContent = (page + 1) + "쪽";
    if (current.failed) {
      status.textContent = "검토 대기열을 불러오지 못했습니다. 새로고침해 주세요.";
      queuePanel.replaceChildren();
      return;
    }
    const rows = current.rows.slice(0, REVIEW_QUEUE_LIMIT);
    status.textContent = rows.length === 0 && page ? "이 쪽에 남은 수정이 없습니다." : rows.length === 0 ? "현재 검토 대기 중인 수정이 없습니다."
      : current.rows.length > REVIEW_QUEUE_LIMIT ? (page ? "100건 표시 · 추가 대기 있음" : "가장 오래된 100건 표시 · 추가 대기 있음") : `검토 대기 ${rows.length}건 표시`;
    if (rows.length === 0) {
      queuePanel.replaceChildren();
      return;
    }
    if (mode.value === "oldest") {
      queuePanel.replaceChildren(list(rows));
      return;
    }
    const grouped = new Map();
    for (const row of rows) {
      if (!grouped.has(row.work_slug)) grouped.set(row.work_slug, []);
      grouped.get(row.work_slug).push(row);
    }
    queuePanel.replaceChildren(...[...grouped.entries()].map(([slug, items]) =>
      h("section", { class: "review-queue-work" }, h("h3", {}, `${title.get(slug) ?? slug} · ${items.length}건`), list(items, true))));
  }

  async function reload(target) {
    prev.disabled = more.disabled = true;
    const mine = ++ticket;
    loading = true;
    refresh.disabled = true;
    status.textContent = "검토 대기열을 불러오는 중입니다.";
    queuePanel.replaceChildren();
    const next = await fetchQueue(work.value, target);
    if (mine !== ticket) return;
    current = next;
    page = target;
    loading = false;
    refresh.disabled = false;
    paint();
  }

  work.addEventListener("change", () => reload(0));
  mode.addEventListener("change", paint);
  refresh.addEventListener("click", () => reload(page));
  paint();

  return [h("h1", {}, "검토 현황"),
    h("p", { class: "lead" }, "작품별 진행률과 사람이 수정한 번역의 검토 상태를 구분해 확인합니다."),
    h("section", { class: "dash-section" },
      h("div", { class: "dash-section-head" }, h("h2", {}, "검토 대기열"),
        h("p", {}, "오래 기다린 수정을 한 쪽에 100건씩 표시합니다. 작품별로도 조회할 수 있습니다.")),
      db && h("div", { class: "jump search" }, work, mode, refresh, prev, position, more), status, queuePanel),
    h("h2", {}, "작품별 진행률"),
    started.length === 0 ? h("p", {}, "번역이 있는 작품이 아직 없습니다.") : h("ul", { class: "recent" }, started.map(item)),
    empty.length > 0 && h("details", {}, h("summary", {}, `아직 번역이 없는 작품 ${empty.length}편`),
      h("ul", {}, empty.map((w) => h("li", {}, h("a", { href: `#/w/${encodeURIComponent(w.slug)}` }, w.title_ko)))))];
}
