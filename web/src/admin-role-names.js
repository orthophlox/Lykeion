import { loadRoleNames, saveRoleNames } from "./data.js";
import { h, toast } from "./dom.js";
import { explain } from "./messages.js";
import { DEFAULT_ROLE_NAMES, normalizeRoleNames, state } from "./state.js";

export async function refreshRoleNames() {
  try {
    state.roleNames = normalizeRoleNames(await loadRoleNames());
  } catch {
    // 스키마 적용 전이나 접속 장애에는 기존 표시 이름을 유지한다.
  }
}

export function roleNamesForm() {
  const fields = Object.entries(DEFAULT_ROLE_NAMES).map(([key, label]) => [key, label,
    h("input", { maxlength: 30, value: state.roleNames[key], autocomplete: "off" })]);
  const status = h("p", { class: "notes", role: "status" });
  const submit = h("button", { type: "submit" }, "역할 이름 저장");
  const defaults = h("button", { type: "button", onclick: () => save({}) }, "역할 이름 기본값으로");
  let saving = false;
  async function save(labels) {
    if (saving || !state.admin || state.blocked) return;
    saving = true;
    const controls = [...fields.map(([, , field]) => field), submit, defaults];
    controls.forEach((control) => { control.disabled = true; });
    status.textContent = "저장 중…";
    try {
      await saveRoleNames(labels);
      state.roleNames = normalizeRoleNames(labels);
      status.textContent = "저장했습니다.";
      if (status.isConnected) {
        await state.render();
        toast("역할 표시 이름을 저장했습니다.");
      }
    } catch (error) {
      status.textContent = explain(error, "역할 이름을 저장하지 못했습니다");
    } finally {
      saving = false;
      controls.forEach((control) => { control.disabled = false; });
    }
  }
  return h("section", {}, h("h2", {}, "역할 표시 이름"),
    h("p", { class: "notes" }, "사이트에 표시되는 이름을 바꿉니다. 권한과 역할 지정은 그대로입니다. 빈칸은 기본 이름을 사용합니다."),
    h("form", { onsubmit: (event) => {
      event.preventDefault();
      const labels = Object.fromEntries(fields.map(([key, , field]) => [key, field.value.trim()]).filter(([, label]) => label));
      void save(labels);
    } },
    h("div", { class: "toolbar" }, fields.map(([, label, field]) => h("label", {}, `${label} `, field))),
    h("div", { class: "toolbar" }, submit, defaults), status));
}
