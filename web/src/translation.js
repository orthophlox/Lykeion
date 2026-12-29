// 한 줄(운문 한 행, 산문 한 구절)의 번역 칸: 보기 -> 수정 -> 이력(변경 비교, 되돌리기).
import { login } from "./auth.js";
import { currentTranslation, db, hideRevision, history, save, setReviewed } from "./data.js";
import { rollbackButton } from "./admin.js";
import { diffWords } from "./diff.js";
import { h, toast } from "./dom.js";
import { dropDraft, readDraft, submitOnCtrlEnter, writeDraft } from "./drafts.js";
import { explain } from "./messages.js";
import { canEdit, canReview, state, statusBadge, when, who } from "./state.js";

// speaker: 번역 위에 적을 화자 이름 (말이 바뀌는 줄에만).
export function translationView(passage, refresh, speaker = "", cite = () => null) {
  const box = h("div", { class: "translation", "data-review-hidden": Boolean(passage.rev && !passage.rev.reviewed_at) });

  async function review(reviewed) {
    try {
      await setReviewed(passage.current_revision_id, reviewed);
      await refresh();
    } catch (error) {
      alert(explain(error, "검토 표시 실패"));
    }
  }

  // 자기 판은 검토할 수 없다(관리자 제외). DB도 같은 규칙으로 거절한다.
  function reviewButton(rev) {
    if (!state.user || !canReview()) return null;
    if (rev.reviewed_at) return h("button", { onclick: () => review(false) }, "검토 취소");
    if (!state.admin && rev.author?.id === state.user.id) return null;
    return h("button", { onclick: () => review(true) }, "검토 완료");
  }

  function show() {
    const rev = passage.rev;
    box.replaceChildren(
      speaker ? h("b", { class: "speaker" }, speaker) : "",
      rev ? h("p", { class: "body" }, rev.body) : h("p", { class: "empty" }, "—"),
      rev?.notes ? h("p", { class: "notes" }, rev.notes) : "",
      rev && !rev.reviewed_at && h("p", { class: "review-filter-note notes" }, "검토 완료 번역이 없습니다."),
      h("div", { class: "meta" },
        statusBadge(rev),
        rev && !rev.is_ai && h("span", {}, who(rev)),
        rev?.created_at && h("time", {}, when(rev.created_at)),
        rev?.reviewed_at && h("span", {}, `검토: ${rev.reviewer?.display_name ?? rev.reviewer_name ?? "이름 없음"}`),
        // 로그인 전에는 로그인으로 안내하고, 승인 전 계정에는 버튼을 숨긴다.
        db && (!state.user || canEdit()) &&
          h("button", { onclick: () => (state.user ? edit()
            : confirm("번역하려면 Google로 로그인한 뒤 관리자의 승인을 받아야 합니다. 로그인할까요?") && login()) }, rev ? "수정" : "번역하기"),
        db && rev && reviewButton(rev),
        db && h("button", { onclick: showHistory }, "이력")),
    );
  }

  // draft: 보관해 둔 저장 전 글 (drafts.js).
  function edit(initial = passage.rev, comment = "", draft = null) {
    if (!state.user || !canEdit() || box.querySelector("form")) return;
    const owner = state.user.id;
    const body = h("textarea", { rows: 3, required: true, "aria-label": "번역문" });
    const notes = h("textarea", { rows: 2, "aria-label": "주석" });
    const reason = h("input", { maxlength: 500, placeholder: "무엇을 왜 고쳤는지 (선택)", "aria-label": "수정 이유" });
    // defaultValue와 다르면 "저장하지 않은 글"이다 (main.js가 화면을 나갈 때 묻는다).
    body.defaultValue = passage.rev?.body ?? "";
    notes.defaultValue = passage.rev?.notes ?? "";
    body.value = draft?.body ?? initial?.body ?? "";
    notes.value = draft?.notes ?? initial?.notes ?? "";
    reason.value = draft?.comment ?? comment;
    // 글을 쓰기 시작한 때의 판. 그 뒤에 남이 고쳤으면 알려 준다.
    let base = draft ? draft.base : passage.current_revision_id;
    const snapshot = () => ({ body: body.value, notes: notes.value, comment: reason.value, base });
    const sameAccount = () => state.user?.id === owner;
    const draftStatus = h("p", { class: "notes" });
    const keep = () => {
      if (!sameAccount()) return false;
      const stored = writeDraft(passage.id, snapshot(), owner);
      draftStatus.textContent = stored ? "임시 보관됨 · 이 브라우저" : "이 브라우저에 임시 보관할 수 없습니다. 현재 입력은 화면에 남아 있습니다.";
      return stored;
    };
    let saving = false;
    let saved = false;
    let hasConflict = base !== passage.current_revision_id;
    let latest = hasConflict ? { id: passage.current_revision_id, body: passage.rev?.body ?? "" } : null;
    const submit = h("button", { type: "submit" }, "저장");
    const status = h("p", { class: "notes", role: "status" });
    const retry = h("button", { type: "button", hidden: true, onclick: () => form.requestSubmit(submit) }, "저장 다시 시도");
    const conflictMessage = h("p", { role: "alert" });
    const inspect = h("button", { type: "button", onclick: async () => {
      inspect.disabled = true;
      try {
        const current = await currentTranslation(passage.id);
        if (!form.isConnected || !sameAccount()) return;
        latest = current;
        updateConflict();
        rebase.focus();
      } catch (error) {
        status.textContent = explain(error, "최신 판 확인 실패");
      } finally {
        inspect.disabled = false;
      }
    } }, "최신 판 확인");
    const rebase = h("button", { type: "button", onclick: () => {
      if (saving || saved || !sameAccount() || !latest) return;
      base = latest.id;
      hasConflict = false;
      latest = null;
      keep();
      updateConflict();
      setSaving(false);
      status.textContent = "최신 판을 기준으로 바꿨습니다. 입력한 번역을 확인한 뒤 저장해 주세요.";
      submit.focus();
    } }, "최신 판을 기준으로 계속 편집");
    const conflict = h("div", { class: "error" }, conflictMessage, inspect, rebase);
    const updateConflict = () => {
      conflict.hidden = !hasConflict;
      inspect.hidden = Boolean(latest);
      rebase.hidden = !latest;
      conflictMessage.textContent = !hasConflict ? "" : latest
        ? `다른 수정이 저장되었습니다. 최신 판: ${latest.body || "(없음)"}`
        : "다른 수정이 저장되었습니다. 입력한 번역은 그대로입니다. 최신 판과 비교한 뒤 다시 저장하세요.";
    };
    updateConflict();
    let open = true;
    const close = () => {
      if (!open) return;
      open = false;
      if (form.isConnected) state.dirty = Math.max(0, state.dirty - 1);
    };
    const cancel = h("button", { type: "button", onclick: async () => {
      if (saving || saved) return;
      if (sameAccount()) dropDraft(passage.id, owner, snapshot());
      close();
      if (sameAccount()) show(); else await refresh();
    } }, "취소");
    const reload = h("button", { type: "button", hidden: true, onclick: async () => {
      if (reload.disabled) return;
      reload.disabled = true;
      try { await refresh(); }
      catch (error) { status.textContent = explain(error, "저장은 완료되었으나 화면 갱신 실패"); }
      finally { reload.disabled = false; }
    } }, "화면 새로고침");
    const setSaving = (busy) => {
      saving = busy;
      form.setAttribute("aria-busy", String(busy));
      for (const control of [body, notes, reason, submit, retry, cancel, inspect, rebase]) {
        control.disabled = busy || saved;
      }
      submit.disabled ||= hasConflict;
    };
    state.dirty++;
    const form = h("form", {
      oninput: keep,
      onkeydown: submitOnCtrlEnter,
      onsubmit: async (event) => {
        event.preventDefault();
        if (saving || saved || hasConflict) return; // 충돌한 판은 새 기준을 확인한 뒤에만 저장한다.
        if (!sameAccount() || !canEdit()) {
          status.textContent = "로그인 계정 또는 편집 권한이 변경되었습니다. 다시 확인해 주세요.";
          return;
        }
        const submitted = snapshot();
        if (!submitted.body.trim()) {
          status.textContent = "번역문이 비어 있습니다.";
          return;
        }
        // 요청 전에도 임시 보관해 실패하거나 화면을 떠나더라도 입력을 되살릴 수 있다.
        const stored = keep();
        retry.hidden = true;
        setSaving(true);
        status.textContent = "저장 중…";
        let revision;
        try {
          const { base: submittedBase, ...payload } = submitted;
          revision = await save(passage.id, submittedBase, payload);
        } catch (error) {
          if (!form.isConnected) return;
          if (error.message === "conflict") {
            hasConflict = true;
            updateConflict();
            status.textContent = "저장 실패 · 다른 수정이 먼저 저장됐습니다.";
          } else {
            status.textContent = `${explain(error, "저장 실패")} ${stored ? "이 브라우저에 임시 보관했습니다." : "입력은 현재 화면에 남아 있습니다."}`;
            retry.hidden = false;
          }
          setSaving(false);
          return;
        }
        dropDraft(passage.id, owner, submitted);
        if (!form.isConnected) return; // 다른 화면의 편집 상태와 갱신을 건드리지 않는다.
        const newer = [body.value, notes.value, reason.value].some((value, i) => value !== [submitted.body, submitted.notes, submitted.comment][i]);
        body.defaultValue = submitted.body;
        notes.defaultValue = submitted.notes;
        if (newer && sameAccount()) {
          base = revision;
          keep();
          status.textContent = "이전 입력을 저장했습니다. 새로 바꾼 내용은 아직 저장되지 않았습니다.";
          setSaving(false);
          return;
        }
        saved = true;
        close();
        setSaving(false);
        status.textContent = "저장했습니다.";
        try { await refresh(); toast("번역을 저장했습니다."); }
        catch (error) {
          status.textContent = explain(error, "저장은 완료되었으나 화면 갱신 실패");
          reload.hidden = false;
        }
      },
    },
      draft && h("p", { class: "notes", role: "status" }, "저장하지 않았던 글을 되살렸습니다."),
      conflict,
      h("label", {}, "번역", body), h("label", {}, "주석", notes), reason, draftStatus, status,
      h("div", { class: "meta" }, submit, retry, cancel, reload, h("small", {}, "Ctrl+Enter로 저장")));
    box.replaceChildren(form);
    setSaving(false);
    if (draft) keep();
  }

  async function hide(rev, hidden) {
    if (hidden && !confirm("이 판의 번역·주석·수정 이유를 모두에게서 숨깁니다. 같은 내용의 판도 함께 숨깁니다.")) return;
    try {
      await hideRevision(rev.id, hidden);
      await showHistory();
    } catch (error) {
      alert(explain(error, "숨기기 실패"));
    }
  }

  async function showHistory() {
    try {
      const revisions = await history(passage.id);
      if (box.querySelector("form")) return;
      box.replaceChildren(
        h("button", { onclick: show }, "← 현재 번역"),
        h("ol", { class: "history" }, revisions.map((rev, i) => {
          const older = revisions[i + 1];
          return h("li", {},
            h("div", { class: "meta" }, statusBadge(rev), h("span", {}, who(rev)),
              h("time", {}, when(rev.created_at)),
              rev.reviewed_at && h("span", {}, `검토: ${rev.reviewer?.display_name ?? rev.reviewer_name ?? "이름 없음"}`)),
            rev.comment && h("p", { class: "comment" }, rev.comment),
            h("p", { class: rev.hidden_at ? "empty" : "body" }, older && !rev.hidden_at && !older.hidden_at
              ? diffWords(older.body, rev.body).map((p) => h(p.type === "add" ? "ins" : p.type === "del" ? "del" : "span", {}, p.text))
              : rev.body),
            older && older.notes !== rev.notes && h("p", { class: "notes" }, `주석: ${rev.notes || "(삭제)"}`),
            !rev.hidden_at && cite(rev),
            state.user && canEdit() && !rev.hidden_at && rev.id !== passage.current_revision_id && h("button", { onclick: () => edit(rev, `${when(rev.created_at)} ${who(rev)} 판으로 되돌림`) }, "이 판으로 되돌리기"),
            state.admin && rev.id !== passage.current_revision_id &&
              h("button", { onclick: () => hide(rev, !rev.hidden_at) }, rev.hidden_at ? "다시 보이기" : "이 판 숨기기"),
            rollbackButton(rev));
        })));
    } catch (error) {
      alert(`이력을 불러오지 못했습니다: ${error.message}`);
    }
  }

  show();
  // 보관해 둔 글이 있으면 화면에 붙은 뒤 편집 칸을 다시 연다.
  if (db && state.user && canEdit() && readDraft(passage.id)) {
    const owner = state.user.id;
    setTimeout(() => {
      if (!box.isConnected || state.user?.id !== owner) return;
      const draft = readDraft(passage.id, owner);
      if (draft) edit(passage.rev, "", draft);
    });
  }
  return box;
}
