import { h } from "./dom.js";
import { state, when } from "./state.js";
import { itStorageReport } from "./data.js";

const mib = (bytes) => Number.isFinite(Number(bytes)) && bytes != null ? `${(Number(bytes) / 1024 ** 2).toLocaleString("ko-KR", { maximumFractionDigits: 2 })} MiB` : "측정 불가";
export async function itAdminView() {
  if (!state.itAdmin || state.blocked) return [h("h1", {}, "IT 운영"), h("p", {}, "IT 관리자 또는 수퍼어드민만 볼 수 있습니다.")];
  let data;
  try { data = await itStorageReport(); } catch { data = null; }
  return [h("h1", {}, "IT 운영 대시보드"),
    h("p", { class: "lead" }, data ? `DB 측정: ${when(data.measured_at)}` : "DB 측정 기능을 연결할 수 없습니다."),
    h("section", { class: "dash-section" }, h("h2", {}, "PostgreSQL 저장량"),
      h("div", { class: "dash-card" }, h("strong", { class: "dash-value" }, mib(data?.database_bytes)),
        h("small", { class: "dash-note" }, "현재 DB 크기 · Supabase 요금제 사용량과 다를 수 있습니다.")),
      h("ul", { class: "recent" }, (data?.tables ?? []).map(t => h("li", {}, t.name, " · ", mib(t.bytes)))),
      h("button", { type: "button", onclick: () => state.render() }, "새로고침")),
    h("section", { class: "dash-section" }, h("h2", {}, "소스와 배포 관리"),
      h("p", {}, "실시간 배포·R2 사용량은 아직 연결되지 않았습니다."),
      h("p", {}, h("a", { href: "https://github.com/orthophlox/Lykeion/pulls", target: "_blank", rel: "noopener noreferrer" }, "GitHub PR 관리"), " · ",
        h("a", { href: "https://github.com/orthophlox/Lykeion/actions", target: "_blank", rel: "noopener noreferrer" }, "CI 실행 결과")))];
}
