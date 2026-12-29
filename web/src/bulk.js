// 여러 줄 편집: 문장이 행을 넘어갈 때 앞뒤 줄을 한 화면에서 고친다.
// 저장은 줄마다 save_translation을 부른다. 권한·충돌·횟수 제한 검사는 줄마다 DB가 한다.
import { save } from "./data.js";
import { changedFields, saveBulkChanges, snapshotBulkChanges } from "./bulk-save.js";
import { h, refLabel } from "./dom.js";
import { readBulkDraft, submitOnCtrlEnter, writeBulkDraft } from "./drafts.js";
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
  const owner = state.user?.id;
  const pageRef = passages[0]?.ref;
  const draft = readBulkDraft(work.slug, pageRef, owner);
  let storedDraft = draft ? JSON.stringify(draft) : null;
  const savedStart = passages.findIndex((row) => row.ref === draft?.first);
  if (savedStart >= 0 && [5, 10, 20].includes(draft.count)) {
    start.value = String(savedStart);
    count.value = String(draft.count);
    reason.value = draft.reason ?? "";
  }
  const draftNotice = h("p", { class: "notes" });
  const retry = h("button", { type: "button", hidden: true, onclick: () => form.requestSubmit(submit) }, "실패한 줄 다시 저장");
  state.dirty++;

  const changed = () => changedFields(fields);
  function keepDraft(discard = false) {
    if (!owner || state.user?.id !== owner) return;
    const updated = changed().map(({ passage, input }) => ({
      ref: passage.ref, base: passage.current_revision_id, body: input.value,
    }));
    const next = !discard && updated.length ? {
      first: fields[0].passage.ref, count: Number(count.value), reason: reason.value, rows: updated,
    } : null;
    if (!next && !storedDraft) return;
    const stored = writeBulkDraft(work.slug, pageRef, owner, next, storedDraft);
    if (stored) storedDraft = next ? JSON.stringify(next) : null;
    draftNotice.textContent = next
      ? stored ? "임시 보관됨 · 이 브라우저" : "임시 보관을 갱신하지 못했습니다. 입력은 지금 화면에 남아 있습니다."
      : "";
  }
  const message = text => {
    status.textContent = text;
    status.hidden = !text;
  };
  const report = messages => {
    problems.replaceChildren(...messages.map(text => h("li", {}, text)));
    problems.hidden = messages.length === 0;
  };
  const show = (saved = null) => {
    const from = Number(start.value);
    fields = passages.slice(from, from + Number(count.value)).map((passage) => {
      const input = h("textarea", { rows: 2, "aria-label": `${refLabel(passage.ref)} 번역` });
      input.defaultValue = passage.rev?.body ?? "";
      const previous = saved?.rows.find((row) => row.ref === passage.ref && typeof row.body === "string");
      if (previous) input.value = previous.body;
      return { passage: previous ? { ...passage, current_revision_id: previous.base ?? null } : passage, input };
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
    keepDraft(true);
    shown = [start.value, count.value];
    message("");
    report([]);
    retry.hidden = true;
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
    if (changed().length === 0 || confirm("저장하지 않은 수정을 버릴까요?")) {
      keepDraft(true);
      close();
    }
  } }, "닫기");
  const setSaving = busy => {
    saving = busy;
    form.setAttribute("aria-busy", String(busy));
    for (const control of [start, count, reason, submit, retry, closeButton, ...fields.map(field => field.input)]) {
      control.disabled = busy;
    }
  };
  const form = h("form", {
    class: "bulk",
    oninput: (event) => { if (event.target === reason || event.target.matches("textarea")) keepDraft(); },
    onkeydown: submitOnCtrlEnter,
    onsubmit: async (event) => {
      event.preventDefault();
      if (saving) return; // Ctrl+Enter나 스크립트 제출도 한 번만 처리한다.
      if (!owner || state.user?.id !== owner) return message("로그인 계정이 변경되었습니다. 다시 확인해 주세요.");
      const changes = snapshotBulkChanges(fields, reason.value);
      report([]);
      const empty = changes.filter(change => !change.payload.body.trim());
      if (empty.length) {
        message("비어 있는 번역을 저장할 수 없습니다. 입력을 확인해 주세요.");
        report(empty.map(change => `${refLabel(change.passage.ref)}: 번역문이 비어 있습니다.`));
        return;
      }
      if (!changes.length) { keepDraft(true); return close(); }
      retry.hidden = true;
      keepDraft();
      setSaving(true);
      let complete = false;
      try {
        const { saved, failed } = await saveBulkChanges(changes, (...args) => {
          if (state.user?.id !== owner) throw new Error("로그인 계정이 변경되었습니다. 다시 확인해 주세요.");
          return save(...args);
        }, (current, total) => message(`저장 중 ${current}/${total}줄…`));
        message(`${changes.length}줄 중 ${saved}줄 저장 · ${failed.length}줄 실패`);
        report(failed.map(({ passage, error }) => `${refLabel(passage.ref)}: ${explain(error, "저장 실패")}`));
        retry.hidden = !failed.length;
        if (form.isConnected) keepDraft();
        // 실패 또는 저장 요청 이후 바뀐 입력이 있으면 창을 유지한다.
        complete = !failed.length && !changed().length;
      } finally {
        setSaving(false);
      }
      if (complete) await close();
    },
  },
    h("div", { class: "toolbar" }, h("strong", {}, "여러 줄 편집"), start, count),
    rows, reason, status, draftNotice, problems,
    h("div", { class: "toolbar" }, submit, retry, closeButton));
  show(savedStart >= 0 ? draft : null);
  if (draft && changed().length) draftNotice.textContent = "이 브라우저에 임시 보관한 번역을 불러왔습니다.";
  list.hidden = true;
  list.before(form);
}
