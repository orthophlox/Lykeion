// 연구 현황: 공개 번역 진행률과 로그인 이용자의 기여, 관리자의 운영 대기열을 한곳에 모은다.
import { badges, db, listWorks, myLines, progress } from "./data.js";
import { h } from "./dom.js";
import { state } from "./state.js";

const number = (value) => Number(value ?? 0).toLocaleString("ko-KR");
const percent = (value, total) => total ? Math.floor(value / total * 100) : 0;

function metric(label, value, note, href) {
  const content = [h("span", { class: "dash-label" }, label),
    h("strong", { class: "dash-value" }, number(value)),
    h("small", { class: "dash-note" }, note)];
  return href
    ? h("a", { class: "dash-card", href }, content)
    : h("div", { class: "dash-card" }, content);
}

export async function dashboardView(catalog, counts) {
  const [works, stats, own, admin] = await Promise.all([
    catalog ?? listWorks(),
    counts ?? progress(),
    state.user ? myLines() : Promise.resolve([]),
    state.admin && db ? badges().catch(() => null) : Promise.resolve(null),
  ]);
  const bySlug = new Map(stats.map((row) => [row.slug, row]));
  const total = stats.reduce((sum, row) => sum + Number(row.total || 0), 0);
  const translated = stats.reduce((sum, row) => sum + Number(row.translated || 0), 0);
  const reviewed = stats.reduce((sum, row) => sum + Number(row.reviewed || 0), 0);
  const active = works.map((work) => ({ ...work, ...(bySlug.get(work.slug) ?? {}) }))
    .filter((work) => Number(work.translated || 0) > 0)
    .sort((a, b) => percent(b.translated, b.total) - percent(a.translated, a.total));
  const featured = active.slice(0, 5);
  const section = (title, description, children) => h("section", { class: "dash-section" },
    h("div", { class: "dash-section-head" }, h("h2", {}, title), h("p", {}, description)), children);
  const cards = h("div", { class: "dash-grid" },
    metric("수록 작품", works.length, "그리스어 · 라틴어 원전", "#/"),
    metric("전체 번역", translated, `전체 ${number(total)}행 중 ${percent(translated, total)}%`, "#/review"),
    metric("검토 완료", reviewed, "검토를 마친 번역 행", "#/review"),
    metric("번역 진행 작품", active.length, "번역이 시작된 작품", "#/"));
  const recent = featured.length
    ? h("ol", { class: "dash-works" }, featured.map((work) => {
      const done = Number(work.translated || 0);
      const all = Number(work.total || 0);
      const ratio = percent(done, all);
      return h("li", {},
        h("a", { href: `#/work/${encodeURIComponent(work.slug)}` }, work.title_ko),
        h("span", { class: "dash-work-author" }, work.author_ko),
        h("div", { class: "dash-progress", role: "progressbar", "aria-label": `${work.title_ko} 번역 진행률`,
          "aria-valuemin": 0, "aria-valuemax": 100, "aria-valuenow": ratio },
          h("span", { style: `width:${ratio}%` })),
        h("small", {}, `${ratio}% · ${number(done)} / ${number(all)}행`));
    }))
    : h("p", { class: "dash-empty" }, "아직 번역이 시작된 작품이 없습니다.");
  const panels = [h("h1", {}, "연구 현황"),
    h("p", { class: "lead" }, "고전 원전의 번역과 검토가 어디까지 진행되었는지 살펴봅니다."),
    cards,
    section("번역 진행", "현재 번역이 진행 중인 작품을 살펴보고 이어서 읽을 수 있습니다.", recent)];
  if (state.user) {
    const waiting = own.filter((line) => line.state === "waiting").length;
    const done = own.filter((line) => line.state === "done").length;
    const changed = own.filter((line) => line.state === "changed").length;
    panels.push(section("나의 연구 활동", "내가 참여한 번역의 현재 상태를 확인합니다.",
      h("div", { class: "dash-grid dash-grid-personal" },
        metric("수정한 행", own.length, "최근 기여 500건 기준", "#/mine"),
        metric("검토 대기", waiting, "검토를 기다리는 번역", "#/mine"),
        metric("검토 완료", done, "검토를 통과한 번역", "#/mine"),
        metric("후속 수정", changed, "다른 이용자가 다시 수정", "#/mine"))));
  } else {
    panels.push(h("p", { class: "dash-callout" }, "로그인하면 나의 번역 활동과 검토 현황을 이곳에서 확인할 수 있습니다."));
  }
  if (state.admin) {
    if (admin) {
      const pending = Number(admin.pending || 0);
      const reports = Number(admin.reports || 0);
      const review = Number(admin.review || 0);
      const outstanding = reports + review;
      panels.push(section("관리자 운영 현황", "신고·번역 검토의 미처리 항목을 한눈에 확인합니다.",
        h("div", { class: "dash-grid dash-grid-admin" },
          metric("전체 처리 대기", outstanding, "신고와 번역 검토의 합계", "#/admin"),
          metric("읽기 전용 회원", pending, "회원 관리", "#/admin"),
          metric("미처리 신고", reports, "신고 관리", "#/admin"),
          metric("번역 검토 대기", review, "검토 현황", "#/review"))));
    } else {
      panels.push(section("관리자 운영 현황", "운영 지표를 불러오지 못했습니다.",
        h("p", { class: "dash-empty", role: "status" }, "잠시 후 새로고침해 주세요. 조회 실패를 0건으로 표시하지 않았습니다.")));
    }
  }
  panels.push(h("p", { class: "dash-footnote" }, "진행률은 현재 저장된 번역 자료를 기준으로 계산합니다. 자동 분석 결과와 사람의 검토 결과는 구분됩니다."));
  return panels;
}

export function researchPanel(works, stats) {
  const content = h("div");
  const panel = h("details", {class:"research-panel"}, h("summary",{}, "연구 현황"), content);
  const owner = state.user?.id;
  let loaded = false;
  async function load() {
    if (loaded || !panel.open || owner !== state.user?.id) return;
    loaded = true;
    content.textContent = "현황을 불러오는 중…";
    try {
      const [, ...sections] = await dashboardView(works, stats.length ? stats : undefined);
      if (owner === state.user?.id && panel.isConnected) content.replaceChildren(...sections);
    } catch {
      loaded = false;
      content.replaceChildren(metric("수록 작품", works.length, "그리스어 · 라틴어 원전"), "상세 통계를 불러오지 못했습니다. ", h("button",{onclick:load},"다시 시도"));
    }
  }
  panel.ontoggle = load;
  return panel;
}
