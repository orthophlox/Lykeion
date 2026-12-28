// 검토 현황: 작품별 진행률과 검토를 기다리는 줄.
import { db, listWorks, progress, reviewQueue } from "./data.js";
import { h, refLabel, rowLink } from "./dom.js";
import { statusOf, when, who } from "./state.js";

const percent = (n, total) => (total ? Math.floor((n / total) * 100) : 0);

export async function reviewView() {
  const [works, stats, queue] = await Promise.all([listWorks(), progress(), db ? reviewQueue() : []]);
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
  // 오래 기다린 수정이 먼저 보이도록 정렬하고 작품별로 묶는다.
  const ordered = [...queue].sort((a, b) => new Date(a.rev.created_at) - new Date(b.rev.created_at));
  const grouped = new Map();
  for (const row of ordered) {
    if (!grouped.has(row.work_slug)) grouped.set(row.work_slug, []);
    grouped.get(row.work_slug).push(row);
  }
  const queuePanel = queue.length === 0
    ? h("p", {}, db ? "현재 검토 대기 중인 수정이 없습니다." : "검토 대기열은 데이터베이스 연결 후 확인할 수 있습니다.")
    : h("div", { class: "review-queue" }, [...grouped.entries()].map(([slug, rows]) =>
      h("section", { class: "review-queue-work" },
        h("h3", {}, `${title.get(slug) ?? slug} · ${rows.length}건`),
        h("ul", { class: "recent" }, rows.map((r) => h("li", {},
          h("a", { href: rowLink(r.work_slug, r.ref) }, refLabel(r.ref)),
          h("p", { class: "body" }, r.rev.body),
          h("div", { class: "meta" },
            h("span", { class: statusOf(r.rev)[1] }, statusOf(r.rev)[0]),
            h("span", {}, who(r.rev)),
            h("time", {}, when(r.rev.created_at)))))))));
  return [h("h1", {}, "검토 현황"),
    h("p", { class: "lead" }, "작품별 진행률과 사람이 수정한 번역의 검토 상태를 구분해 확인합니다."),
    started.length === 0 ? h("p", {}, "번역이 있는 작품이 아직 없습니다.") : h("ul", { class: "recent" }, started.map(item)),
    empty.length > 0 && h("details", {}, h("summary", {}, `아직 번역이 없는 작품 ${empty.length}편`),
      h("ul", {}, empty.map((w) => h("li", {}, h("a", { href: `#/w/${encodeURIComponent(w.slug)}` }, w.title_ko))))),
    h("section", { class: "dash-section" },
      h("div", { class: "dash-section-head" },
        h("h2", {}, `검토 대기열 (${queue.length}${queue.length === 100 ? "+" : ""})`),
        h("p", {}, "오래 기다린 수정부터 표시하며 작품별로 묶었습니다. 목록은 최대 100건까지 불러옵니다.")),
      queuePanel)];
}
