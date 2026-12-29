// 관리자에게 이미 반환된 회원만 브라우저에서 검색한다. 권한 판정이나 DB 쓰기는 하지 않는다.
import { h } from "./dom.js";
import { roleName } from "./state.js";

const groups = ["pending", "reviewer", "editor", "superadmin", "admin", "it_admin", "blocked"];
const normalize = (value) => String(value ?? "").normalize("NFKC").toLowerCase();

export function memberGroup(member) {
  if (member.is_blocked) return "blocked";
  if (member.is_superadmin) return "superadmin";
  if (member.is_admin) return "admin";
  if (member.is_it_admin) return "it_admin";
  return member.role;
}

export function filterMembers(members, query = "", role = "") {
  const words = normalize(query).trim().split(/\s+/).filter(Boolean);
  return members.filter((member) => {
    if (role && memberGroup(member) !== role) return false;
    const values = [member.display_name, member.email, member.id].map(normalize);
    return words.every((word) => values.some((value) => value.includes(word)));
  });
}

export function memberDirectory(members, renderRow) {
  const GROUPS = groups.map((key) => [key, key === "blocked" ? "차단" : roleName(key)]);
  const input = h("input", { type: "search", placeholder: "이름, 이메일, 회원 ID", "aria-label": "회원 검색" });
  const role = h("select", { "aria-label": "회원 역할 필터" },
    h("option", { value: "" }, "모든 역할"),
    GROUPS.map(([value, label]) => h("option", { value }, label)));
  const reset = h("button", { type: "button" }, "필터 초기화");
  const status = h("p", { class: "notes", role: "status" });
  const list = h("div");
  function refresh() {
    const filtered = filterMembers(members, input.value, role.value);
    const active = Boolean(input.value.trim() || role.value);
    status.textContent = `전체 ${members.length}명 중 ${filtered.length}명`;
    reset.disabled = !active;
    list.replaceChildren(...GROUPS.filter(([key]) => !role.value || role.value === key).map(([key, label]) => {
      const rows = filtered.filter((member) => memberGroup(member) === key);
      if (active && !rows.length) return null;
      return h("section", {}, h("h3", {}, `${label} (${rows.length})`),
        rows.length ? h("ul", { class: "recent" }, rows.map(renderRow)) : h("p", {}, "없습니다."));
    }).filter(Boolean));
    if (active && !filtered.length) list.append(h("p", {}, "검색 조건에 맞는 회원이 없습니다."));
  }
  input.addEventListener("input", refresh);
  role.addEventListener("change", refresh);
  reset.addEventListener("click", () => { input.value = ""; role.value = ""; refresh(); input.focus(); });
  refresh();
  return h("section", {}, h("h2", {}, "회원 관리"),
    h("div", { class: "jump search" }, input, role, reset), status, list);
}
