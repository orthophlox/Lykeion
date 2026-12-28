// 여러 줄 편집: 문장이 행을 넘어갈 때 앞뒤 줄을 한 화면에서 고친다.
// 저장은 줄마다 save_translation을 부른다. 권한·충돌·횟수 제한 검사는 줄마다 DB가 한다.
import { save } from "./data.js";
import { changedFields, saveBulkChanges, snapshotBulkChanges } from "./bulk-save.js";
import { h, refLabel } from "./dom.js";
import { submitOnCtrlEnter } from "./drafts.js";
import { explain } from "./messages.js";
import { state } from "./state.js";

export function bulkEditor(list, passages, work) {
  if (list.previousElementSibling?.classList.contains("bulk")) return;
  const start = h("select", { "aria-label": "시작 줄" }, passages.map((p, i) => h("option", { value: i }, refLabel(p.ref))));
  const count = h("select", { "aria-label": "줄 수" }, [5, 10, 20].map((n) => h("option", { value: n }, `${n}줄`)));
  const rows = h("div");
  const reason = h("input", { maxlength: 500, placeholder: "무엇을 왜 고쳤는지 (선택)", "aria-label": "수정 이유" });
  const submit = h("button", { type: "submit" }, "바뀐 줄 저장");
  const status = h("p", { class: "notes", role: "status", hidden: true });
  const problems = h("ul", { class: "notes", hidden: true });
  let fields = [];
  let saving = false;
  state.dirty++;

  const changed = () => changedFields(fields);
  const message = text => {
    status.textContent = text;
    status.hidden = !text;
  };
  const report = messages => {
    problems.replaceChildren(...messages.map(text => h("li", {}, text)));
    problems.hidden = messages.length === 0;
  };
  const show = () => {
    const from = Number(start.value);
    fields = passages.slice(from, from + Number(count.value)).map((passage) => {
      const input = h("textarea", { rows: 2, "aria-label": `${refLabel(passage.ref)} 번역` });
      input.defaultValue = passage.rev?.body ?? "";
      return { passage, input };
    });
    rows.replaceChildren(...fields.map(({ passage, input }) => h("div", { class: "bulk-row" },
      h("span", { class: "ref" }, refLabel(passage.ref)), h("p", { class: "original", lang: work.lang }, passage.text), input)));
  };
  let shown = [start.value, count.value];
  const reshow = () => {
    if (saving) { [start.value, count.value] = shown; return; }
    if (changed().length > 0 && !confirm("저장하지 않은 수정이 사라집니다. 계속할까요?")) {
      [start.value, count.value] = shown;
      return;
    }
    shown = [start.value, count.value];
    message("");
    report([]);
    show();
  };
  start.addEventListener("change", reshow);
  count.addEventListener("change", reshow);

  const close = async () => {
    if (saving || !form.isConnected) return;
    state.dirty = Math.max(0, state.dirty - 1);
    form.remove();
    list.hidden = false;
    await state.render();
  };
  const closeButton = h("button", { type: "button", onclick: () => {
    if (saving) return;
    if (changed().length === 0 || confirm("저장하지 않은 수정을 버릴까요?")) close();
  } }, "닫기");
  const setSaving = busy => {
    saving = busy;
    form.setAttribute("aria-busy", String(busy));
    for (const control of [start, count, reason, submit, closeButton, ...fields.map(field => field.input)]) {
      control.disabled = busy;
    }
  };
  const form = h("form", {
    class: "bulk",
    onkeydown: submitOnCtrlEnter,
    onsubmit: async (event) => {
      event.preventDefault();
      if (saving) return; // Ctrl+Enter나 스크립트 제출도 한 번만 처리한다.
      const changes = snapshotBulkChanges(fields, reason.value);
      report([]);
      const empty = changes.filter(change => !change.payload.body.trim());
      if (empty.length) {
        message("비어 있는 번역을 저장할 수 없습니다. 입력을 확인해 주세요.");
        report(empty.map(change => `${refLabel(change.passage.ref)}: 번역문이 비어 있습니다.`));
        return;
      }
      if (!changes.length) return close();
      const owner = state.user?.id;
      setSaving(true);
      let complete = false;
      try {
        const { saved, failed } = await saveBulkChanges(changes, (...args) => {
          if (state.user?.id !== owner) throw new Error("로그인 계정이 변경되었습니다. 다시 확인해 주세요.");
          return save(...args);
        }, (current, total) => message(`저장 중 ${current}/${total}줄…`));
        message(`${changes.length}줄 중 ${saved}줄 저장 · ${failed.length}줄 실패`);
        report(failed.map(({ passage, error }) => `${refLabel(passage.ref)}: ${explain(error, "저장 실패")}`));
        // 실패 또는 저장 요청 이후 바뀐 입력이 있으면 창을 유지한다.
        complete = !failed.length && !changed().length;
      } finally {
        setSaving(false);
      }
      if (complete) await close();
    },
  },
    h("div", { class: "toolbar" }, h("strong", {}, "여러 줄 편집"), start, count),
    rows, reason, status, problems,
    h("div", { class: "toolbar" }, submit, closeButton));
  show();
  list.hidden = true;
  list.before(form);
}
