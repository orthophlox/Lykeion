import { assignments } from "./assignments.js";
// 관리자 화면과 "차단 + 전체 롤백" 버튼.
import { db, activityWarnings, editingPause, getPromotion, listMembers, listPermissions, setPermission, listReports, resolveReport, rollbackUser, savePromotion, setAdmin, setItAdmin, setSuperadmin, setRole, unblock } from "./data.js";
import { restoredLinks, workRequests } from "./admin-extra.js";
import { memberDirectory } from "./admin-members.js";
import { h, refLabel, rowLink } from "./dom.js";
import { explain } from "./messages.js";
import { state, when } from "./state.js";

// 미리보기로 건수를 확인받은 뒤 차단 + 롤백한다.
async function rollback(author) {
  try {
    const plan = await rollbackUser(author.id, true);
    const ok = confirm(`${author.display_name} (${author.id})\n이 사용자를 차단하고 수정을 되돌립니다.\n\n` +
      `이전 판으로 복원: ${plan.restored}건\n미번역으로 비움: ${plan.cleared}건\n` +
      `남이 덧고쳐 그대로 두는 단락: ${plan.review.length}건\n숨길 댓글: ${plan.comments}건\n숨길 읽을거리: ${plan.resources}건\n` +
      `직접 확인할 표기집 항목: ${plan.glossary.join(", ") || "없음"}\n\n계속할까요?`);
    if (!ok) return;
    const done = await rollbackUser(author.id, false);
    const list = done.review.map((r) => `${r.work} ${refLabel(r.ref)}`).join("\n");
    alert(`롤백했습니다. 복원 ${done.restored}건, 비움 ${done.cleared}건.` + (list ? `\n\n직접 확인할 단락:\n${list}` : ""));
    await state.render();
  } catch (error) {
    alert(explain(error, "롤백 실패"));
  }
}

export function rollbackButton(rev) {
  return state.admin && !rev.is_ai && rev.author && rev.author.id !== state.user?.id
    && h("button", { class: "danger", onclick: () => rollback(rev.author) }, "차단 + 전체 롤백");
}

const ROLE_NAMES = { pending: "읽기 전용", editor: "기여자", reviewer: "검토자" };

async function change(action) {
  try {
    await action();
    await state.render();
  } catch (error) {
    alert(explain(error));
  }
}

function memberRow(m) {
  const roleButton = (role, label) => h("button", { onclick: () => change(() => setRole(m.id, role)) }, label);
  const self = m.id === state.user?.id;
  const grant = (admin, label, question) => h("button", { onclick: () => confirm(question) && change(() => setAdmin(m.id, admin)) }, label);
  const actions = m.is_admin ? [h("span", { class: "badge" }, "관리자"),
      state.superadmin && !m.is_superadmin && !self && grant(false, "관리자 해제", `${m.display_name} 님의 관리자 권한을 거둘까요?`)]
    : m.is_blocked ? [h("button", { onclick: () => change(() => unblock(m.id)) }, "차단 해제")]
    : [
        m.role === "pending" && roleButton("editor", "기여자로 지정"),
        m.role !== "reviewer" && roleButton("reviewer", "검토자로"),
        m.role === "reviewer" && roleButton("editor", "기여자로"),
        m.role !== "pending" && roleButton("pending", "읽기 전용으로"),
        state.superadmin && grant(true, "관리자로 지정", `${m.display_name} (${m.email ?? m.id}) 님을 관리자로 지정할까요?\n` +
          "관리자는 회원 관리·차단, 역할 지정, 작품 관리를 모두 할 수 있습니다."),
        !m.is_it_admin && rollbackButton({ is_ai: false, author: m }),
      ];
  const operations = state.superadmin && !self && !m.is_blocked ? [
    !m.is_superadmin && h("button", { onclick: () => confirm("IT 관리자 권한을 변경할까요?") && change(() => setItAdmin(m.id, !m.is_it_admin)) }, m.is_it_admin ? "IT 관리자 해제" : "IT 관리자로 지정"),
    h("button", { onclick: () => confirm("수퍼어드민 권한을 변경할까요?") && change(() => setSuperadmin(m.id, !m.is_superadmin)) }, m.is_superadmin ? "수퍼어드민 해제" : "수퍼어드민 지정"),
  ] : [];
  return h("li", {},
    h("div", {}, h("strong", {}, m.display_name), m.is_superadmin && h("span", { class: "badge" }, "수퍼어드민"), m.is_it_admin && !m.is_superadmin && h("span", { class: "badge" }, "IT 관리자"), ` ${m.email ?? ""}`),
    h("small", {}, `${m.id} · 수정 ${m.edits}건 · 검토 통과 ${m.passed ?? 0}줄`),
    h("div", { class: "meta" }, actions, operations));
}

const PERMS = {
  edit: "번역 고치기",
  wiki_edit: "철학 사전 편집",
  comment: "댓글·번역안 쓰기",
  report: "신고하기",
  resource: "읽을거리 추가",
  review: "검토 완료 표시",
  glossary: "표기집 고치기",
  sections: "목차 고치기",
};

// 역할별 권한표. 누르면 바로 저장한다. 조회 오류를 빈 권한표와 구분한다.
function permissionTable(granted) {
  if (!granted) return h("p", { role: "alert" }, "역할별 권한을 불러오지 못했습니다. 새로고침해 주세요.");
  const has = new Set(granted.map((g) => `${g.role}:${g.perm}`));
  const box = (role, perm) => {
    const input = h("input", { type: "checkbox", "aria-label": `${ROLE_NAMES[role]} ${PERMS[perm]}`,
      onchange: async () => {
        input.disabled = true;
        try {
          await setPermission(role, perm, input.checked);
        } catch (error) {
          input.checked = !input.checked;
          alert(explain(error, "저장하지 못했습니다"));
        }
        input.disabled = false;
      } });
    input.checked = has.has(`${role}:${perm}`);
    return h("td", {}, input);
  };
  const always = () => h("td", {}, h("input", { type: "checkbox", checked: true, disabled: true, "aria-label": "관리자는 항상 가능" }));
  return h("section", {}, h("h2", {}, "역할별 권한"),
    h("p", {}, "누르면 바로 저장되고, 이용자가 새로고침하면 화면에 반영됩니다. 신규 가입자는 기여자로 시작합니다. 회원·작품 관리와 차단·롤백은 관리자만 합니다."),
    h("div", { class: "perms-scroll", role: "region", "aria-label": "역할별 권한표", tabindex: "0" },
      h("table", { class: "perms" },
        h("thead", {}, h("tr", {}, ["할 수 있는 일", "기여자", "검토자", "관리자"].map((t) => h("th", { scope: "col" }, t)))),
        h("tbody", {}, Object.entries(PERMS).map(([perm, label]) =>
          h("tr", {}, h("th", { scope: "row" }, label), box("editor", perm), box("reviewer", perm), always()))))));
}

// 검토자 자동 승격의 기준. 설정을 못 읽으면(schema.sql 적용 전) 칸을 숨긴다.
function promotionForm(after) {
  if (after === null) return null;
  const input = h("input", { type: "number", min: 0, max: 100000, required: true, "aria-label": "승격 기준 줄 수" });
  input.value = after;
  const result = h("p", { class: "notes", role: "status" });
  return h("section", {}, h("h2", {}, "검토자 자동 승격"),
    h("p", {}, "남의 검토를 통과한 줄이 이 수 이상인 기여자는 검토자가 됩니다. 0이면 자동으로 올리지 않습니다. 직접 검토자에서 내린 사람은 다시 올리지 않습니다."),
    h("form", { class: "inline", onsubmit: async (event) => {
      event.preventDefault();
      try {
        const count = await savePromotion(Number(input.value));
        if (!count) { result.textContent = "저장했습니다."; return; }
        alert(`저장했습니다. ${count}명이 검토자가 되었습니다.`);
        await state.render();
      } catch (error) {
        result.textContent = explain(error, "저장하지 못했습니다");
      }
    } }, input, h("button", { type: "submit" }, "저장")), result);
}

function pauseControl() {
  const status = h("p", { role: "status" });
  let paused;
  const button = h("button", { type: "button", disabled: true, onclick: () => {
    if (confirm(button.textContent + "할까요?")) update(!paused);
  } });
  async function update(value) {
    button.disabled = true;
    try {
      paused = await editingPause(value);
      if (typeof paused !== "boolean") throw new Error();
      status.textContent = paused ? "공동 편집 중지 중" : "공동 편집 가능";
      button.textContent = paused ? "공동 편집 재개" : "공동 편집 중지";
      button.disabled = false;
    } catch { status.textContent = "편집 상태를 확인하지 못했습니다. 새로고침해 주세요."; }
  }
  update(null);
  return h("details", {}, h("summary", {}, "긴급 편집 관리"),
    h("p", {}, "관리자를 포함한 번역·검토·댓글·표기·자료 편집을 중지합니다. 신고와 관리·복구, 자동 동기화는 유지됩니다."), status, button);
}

function auditLog() {
  const list = h("ol", { class:"recent" });
  const status = h("p", {role:"status"});
  const more = h("button", {type:"button"}, "이전 기록 보기");
  let last;
  async function load() {
    if (more.disabled || !state.admin) return;
    more.disabled = true;
    status.textContent = "기록을 읽고 있습니다.";
    try {
      let query = db.from("admin_events").select("id,actor,action,target,created_at").order("id",{ascending:false}).limit(51);
      if (last) query = query.lt("id",last);
      const {data,error} = await query;
      if (error || !state.admin) throw Error();
      for (const event of data.slice(0,50)) {
        list.append(h("li",{},h("strong",{},event.action)," · ",event.target,
          h("p",{class:"notes"},when(event.created_at)," · 처리 계정 ",event.actor)));
        last = event.id;
      }
      more.hidden = data.length <= 50;
      status.textContent = last ? list.childElementCount + "건 표시" : "기록이 없습니다.";
    } catch { status.textContent = "감사 기록 조회 실패 · 다시 시도하세요."; }
    finally { more.disabled = false; }
  }
  const panel = h("details", {}, h("summary", {}, "관리자 감사 기록"), status,list,more);
  panel.ontoggle = () => { if (panel.open && !last) load(); };
  more.onclick = load;
  return panel;
}

export async function adminView() {
  if (!state.admin) return [h("p", {}, "관리자만 볼 수 있습니다.")];
  const [members, reports, works, after, granted] = await Promise.all([listMembers(), listReports(), workRequests(),
    getPromotion().catch(() => null), listPermissions().catch(() => null)]);
  const restored = await restoredLinks(members);
  const warnings = await activityWarnings().catch(() => null);
  const reported = h("section", {}, h("h2", {}, `신고 (${reports.length})`),
    reports.length === 0 ? h("p", {}, "없습니다.") : h("ul", { class: "recent" }, reports.map((r) => h("li", {},
      h("div", { class: "meta" }, h("a", { href: rowLink(r.work_slug, r.ref) }, refLabel(r.ref)), h("span", {}, r.reporter), h("time", {}, when(r.created_at)),
        h("button", { onclick: () => change(() => resolveReport(r.id)) }, "처리됨")),
      h("p", { class: "body" }, r.reason)))));
  return [h("h1", {}, "관리"),
    h("p", { class: "lead" }, "역할을 변경하기 전에 이메일을 확인하세요. 차단을 풀면 읽기 전용 상태가 됩니다."),
    !Array.isArray(warnings) ? h("p", {}, "최근 활동을 확인하지 못했습니다.") : warnings.length > 0 &&
      h("section", { role: "alert" }, h("h2", {}, "집중 활동 확인 · 최근 10분"),
        h("p", {class:"notes"}, "동일 문구 4회, 게시글 합산 16건, 1분간 수정 30건 등을 표시합니다. 정상적인 일괄 작업인지 확인하세요."),
        warnings.map(w => h("p", {}, w.member, " · ", w.activity, " ", w.amount, "건"))),
    auditLog(), pauseControl(), assignments(members), reported,
    permissionTable(granted),
    promotionForm(after),
    memberDirectory(members, memberRow),
    ...[works, restored].filter(Boolean)];
}
