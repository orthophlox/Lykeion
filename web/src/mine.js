// 내 기여: 내가 고친 줄이 지금 어떤 상태인지.
import { listWorks, myLines } from "./data.js";
import { h, refLabel, rowLink } from "./dom.js";
import { state, when } from "./state.js";
import { filterMineLines } from "./mine-filter.js";

const GROUPS = { waiting: "검토 대기", changed: "남이 다시 고침", done: "검토 완료" };

export async function mineView() {
  if (!state.user) return [h("h1", {}, "내 기여"), h("p", {}, "로그인하면 볼 수 있습니다.")];
  const [lines, works] = await Promise.all([myLines(), listWorks()]);
  const title = new Map(works.map((w) => [w.slug, w.title_ko]));
  const counts = Object.fromEntries(Object.keys(GROUPS).map((key) => [key, lines.filter((l) => l.state === key).length]));
  const byWork = new Map();
  for (const line of lines) {
    if (!byWork.has(line.work_slug)) byWork.set(line.work_slug, []);
    byWork.get(line.work_slug).push(line);
  }
  const activity = [...byWork.entries()].sort((a, b) => b[1].length - a[1].length);
  const query = h("input", { type: "search", "aria-label": "내 기여 검색", placeholder: "작품명·줄 번호·번역문 검색" });
  const selected = h("select", { "aria-label": "내 기여 상태" },
    h("option", { value: "" }, "모든 상태"),
    Object.entries(GROUPS).map(([key, name]) => h("option", { value: key }, name)));
  const result = h("div", {});
  const status = h("p", { class: "notes", role: "status" });
  function update() {
    const filtered = filterMineLines(lines, title, query.value, selected.value);
    status.textContent = `전체 ${lines.length}건 중 ${filtered.length}건 표시`;
    result.replaceChildren(...Object.entries(GROUPS).flatMap(([key, name]) => {
      const items = filtered.filter((l) => l.state === key);
      if (!items.length) return [];
      return [h("section", { class: "dash-section" }, h("h2", {}, `${name} (${items.length})`),
        h("ul", { class: "recent" }, items.map((l) => h("li", {},
          h("a", { href: rowLink(l.work_slug, l.ref) }, `${title.get(l.work_slug) ?? l.work_slug} ${refLabel(l.ref)}`),
          h("p", { class: "body" }, l.body ?? "(지금은 번역이 없습니다)"),
          h("div", { class: "meta" }, h("time", {}, when(l.at)))))))];
    }));
    if (!filtered.length) result.append(h("p", { class: "dash-empty" }, "조건에 맞는 기여가 없습니다."));
  }
  query.addEventListener("input", update);
  selected.addEventListener("change", update);
  update();
  return [h("h1", {}, "내 기여"),
    h("p", { class: "lead" }, `최근 기여 ${lines.length}건의 검토 상태와 작품별 참여 현황입니다.`),
    h("div", { class: "dash-grid dash-grid-personal" },
      ...Object.entries(GROUPS).map(([key, name]) => h("div", { class: "dash-card" },
        h("span", { class: "dash-label" }, name),
        h("strong", { class: "dash-value" }, counts[key].toLocaleString("ko-KR")),
        h("small", { class: "dash-note" }, "현재 상태 기준")))),
    h("section", { class: "dash-section" },
      h("div", { class: "dash-section-head" }, h("h2", {}, "작품별 참여"), h("p", {}, "최근 기여 목록에서 작품별 참여량을 집계합니다.")),
      activity.length ? h("ul", { class: "mine-work-list" }, activity.map(([slug, rows]) =>
        h("li", {},
          h("a", { href: `#/work/${encodeURIComponent(slug)}` }, title.get(slug) ?? slug),
          h("strong", {}, `${rows.length}행`),
          h("small", {}, `최근 ${when(rows[0].at)}`))))
        : h("p", {}, "아직 등록된 기여가 없습니다.")),
    h("section", { class: "dash-section" }, h("h2", {}, "기여 내역"), h("div", { class: "jump search" }, query, selected), status, result)];
}
