import { listAdminAudit } from "./data.js";
import { h } from "./dom.js";
import { explain } from "./messages.js";
import { DEFAULT_ROLE_NAMES, normalizeRoleNames, state } from "./state.js";

const labels = {
  member_access: "회원 권한",
  member_block: "차단·해제",
  role_permission: "역할별 권한",
  role_labels: "역할 표시 이름",
};
const fields = {
  role: "역할", is_admin: "관리자 권한", is_it_admin: "IT 관리자 권한", is_superadmin: "수퍼어드민 권한",
  is_blocked: "차단", enabled: "사용", permission: "권한",
};
const permissions = {
  edit: "번역 고치기", comment: "댓글·번역안 쓰기", report: "신고", resource: "읽을거리 추가",
  review: "검토 완료 표시", glossary: "표기집 고치기", sections: "목차 고치기",
};
const timestamp = new Intl.DateTimeFormat("ko-KR", { dateStyle: "medium", timeStyle: "medium" });

function valueLabel(key, value) {
  if (key === "role") return DEFAULT_ROLE_NAMES[value] ?? value;
  if (key === "permission") return permissions[value] ?? value;
  if (typeof value === "boolean") return value ? "예" : "아니요";
  return value ?? "—";
}

function eventRow(event) {
  const displayNames = event.action === "role_labels";
  const before = displayNames ? normalizeRoleNames(event.before_values) : event.before_values;
  const after = displayNames ? normalizeRoleNames(event.after_values) : event.after_values;
  const changes = Object.keys({ ...before, ...after }).filter((key) => before[key] !== after[key]);
  const subject = event.action === "role_permission"
    ? [valueLabel("role", event.subject), permissions[after.permission] ?? after.permission].filter(Boolean).join(" · ")
    : event.subject_name ? `${event.subject_name} (${event.subject})` : event.subject;
  const actor = event.actor_name ? `${event.actor_name} (${event.actor_id})` : event.actor_id ?? "DB 작업";
  return h("li", {},
    h("div", { class: "meta" }, h("strong", {}, labels[event.action] ?? event.action),
      h("time", { datetime: event.happened_at }, timestamp.format(new Date(event.happened_at)))),
    h("p", { class: "notes" }, `실행 계정 ${actor}`, subject && ` · 대상 ${subject}`),
    changes.length ? h("ul", { class: "audit-changes" }, changes.map((key) => {
      const label = displayNames ? DEFAULT_ROLE_NAMES[key] : fields[key];
      const format = displayNames ? (value) => value : (value) => valueLabel(key, value);
      return h("li", {}, `${label ?? key} · ${format(before[key])} → ${format(after[key])}`);
    })) : h("p", { class: "notes" }, "표시되는 이름은 그대로입니다."));
}

export function adminAuditView() {
  const heading = h("h1", {}, "관리자 감사 로그");
  if (!state.admin || state.blocked) return [heading, h("p", {}, "관리자만 볼 수 있습니다.")];
  const owner = state.user?.id;
  const filter = h("select", { "aria-label": "감사 로그 종류" }, h("option", { value: "" }, "모든 변경"),
    Object.entries(labels).map(([key, label]) => h("option", { value: key }, label)));
  const status = h("p", { role: "status" });
  const results = h("ul", { class: "recent" });
  const more = h("button", { type: "button", hidden: true }, "이전 기록 더 보기");
  const retry = h("button", { type: "button", hidden: true }, "다시 불러오기");
  let before = null;
  let requested = 0;

  async function load(append = false) {
    const request = ++requested;
    const active = () => request === requested && owner === state.user?.id && state.admin && !state.blocked;
    if (!append) {
      before = null;
      results.replaceChildren();
    }
    more.hidden = retry.hidden = true;
    status.textContent = "기록을 불러오는 중입니다.";
    try {
      const rows = await listAdminAudit(before, filter.value);
      if (!active()) return;
      const page = rows.slice(0, 50);
      results.append(...page.map(eventRow));
      before = page.at(-1)?.id ?? before;
      more.hidden = rows.length <= page.length;
      status.textContent = results.children.length ? `${results.children.length}건 표시` : "이 조건에 해당하는 기록이 없습니다.";
    } catch (error) {
      if (!active()) return;
      status.textContent = explain(error, "감사 로그를 불러오지 못했습니다");
      retry.hidden = false;
      retry.onclick = () => load(append);
    }
  }
  filter.addEventListener("change", () => void load());
  more.addEventListener("click", () => void load(true));
  void load();
  return [heading, h("p", { class: "lead" }, "기능을 적용한 뒤 변경된 회원 권한, 차단 상태, 역할별 권한과 표시 이름을 확인합니다."),
    h("div", { class: "toolbar" }, h("a", { href: "#/admin" }, "회원·작품 관리로"), filter),
    status, results, more, retry];
}
