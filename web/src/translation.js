// 한 줄(운문 한 행, 산문 한 구절)의 번역 칸: 보기 -> 수정 -> 이력(변경 비교, 되돌리기).
import { login } from "./auth.js";
import { db, editSignal, hideRevision, history, save, requestChanges, setReviewed } from "./data.js";
import { rollbackButton } from "./admin.js";
import { diffWords } from "./diff.js";
import { h } from "./dom.js";
import { dropDraft, readDraft, submitOnCtrlEnter, writeDraft } from "./drafts.js";
import { explain } from "./messages.js";
import { canEdit, canReview, state, statusOf, when, who } from "./state.js";

// speaker: 번역 위에 적을 화자 이름 (말이 바뀌는 줄에만).
export function translationView(passage, refresh, speaker = "", cite = () => null) {
  const box = h("div", { class: "translation" });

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
    const checks = ["누락·첨가", "의미·오역", "고유명사·용어", "문법·구문"];
    const progress = h("button", { type:"button", "aria-expanded":"false" }, "검토 체크리스트 · 0/4");
    const inputs = checks.map(() => h("input",{type:"checkbox", onchange:() => {
      progress.textContent = "검토 체크리스트 · " + inputs.filter(x => x.checked).length + "/4";
    }}));
    const panel = h("fieldset", { class:"notes" }, h("legend", {}, "이 판 검토 메모 · 화면을 닫으면 초기화됩니다"),
      checks.map((text,i) => h("label",{},inputs[i]," " + text + " ")));
    progress.onclick = () => {
      if (panel.isConnected) panel.remove();
      else box.append(panel);
      progress.setAttribute("aria-expanded", String(panel.isConnected));
    };
    return [progress,
      h("button", { onclick: () => review(true) }, "검토 완료"),
      !rev.changes_requested_at && rev.author?.id !== state.user.id && h("button", { onclick: async () => {
        const reason = prompt("수정 요청 사유를 입력하세요. 공개 토론에 남습니다.")?.trim();
        if (!reason) return;
        try { await requestChanges(passage.current_revision_id, reason); }
        catch (error) { alert(explain(error, "수정 요청 실패")); return; }
        await refresh();
      } }, "수정 요청")];
  }

  function show() {
    const rev = passage.rev;
    box.replaceChildren(
      speaker ? h("b", { class: "speaker" }, speaker) : "",
      rev ? h("p", { class: "body" }, rev.body) : h("p", { class: "empty" }, "—"),
      rev?.notes ? h("p", { class: "notes" }, rev.notes) : "",
      h("div", { class: "meta" },
        rev ? h("span", { class: statusOf(rev)[1] },
          (rev.is_ai ? "AI 초벌" : "사람 수정") + " · " +
          (rev.changes_requested_at ? "수정 요청" : rev.reviewed_at ? "검토 완료" : "미검토"))
          : h("span", {class:"badge"}, "미번역"),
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
    const keep = () => { if (sameAccount()) writeDraft(passage.id, snapshot(), owner); };
    let saving = false;
    let saved = false;
    const conflict = base !== passage.current_revision_id
      ? h("div", { class: "error", role: "alert" },
        h("p", {}, `편집을 시작한 뒤 다른 사람이 번역을 수정했습니다. 최신 판: ${passage.rev?.body ?? "(없음)"}`),
        h("button", { type: "button", onclick: () => {
          if (saving || saved || !sameAccount()) return;
          base = passage.current_revision_id; keep(); conflict.remove();
        } }, "최신 판을 기준으로 계속 편집"))
      : null;
    const submit = h("button", { type: "submit" }, "저장");
    const status = h("p", { class: "notes", role: "status" });
    let open = true;
    const presence = h("p", { class: "notes", role: "status" });
    // 신호는 참고용이다. 저장 시에는 항상 DB의 기준 판 검사를 거친다.
    async function pulse() {
      if (!open || !sameAccount() || !form.isConnected) return;
      if (!document.hidden) {
        try {
          const busy = await editSignal(passage.id, true);
          presence.textContent = busy ? "다른 기여자도 이 줄을 편집 중입니다." : "";
        } catch { presence.textContent = ""; }
      }
      if (open && form.isConnected) setTimeout(pulse, 25000);
    }
    const close = () => {
      if (!open) return;
      open = false;
      if (sameAccount()) editSignal(passage.id, false).catch(() => {});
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
      for (const control of [body, notes, reason, submit, cancel, conflict?.querySelector("button")].filter(Boolean)) {
        control.disabled = busy || saved;
      }
    };
    state.dirty++;
    const form = h("form", {
      oninput: keep,
      onkeydown: submitOnCtrlEnter,
      onsubmit: async (event) => {
        event.preventDefault();
        if (saving || saved) return; // Ctrl+Enter나 반복 제출은 한 번만 처리한다.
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
        writeDraft(passage.id, submitted, owner);
        setSaving(true);
        status.textContent = "저장 중…";
        let revision;
        try {
          const { base: submittedBase, ...payload } = submitted;
          revision = await save(passage.id, submittedBase, payload);
        } catch (error) {
          status.textContent = explain(error, "저장 실패");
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
        try { await refresh(); }
        catch (error) {
          status.textContent = explain(error, "저장은 완료되었으나 화면 갱신 실패");
          reload.hidden = false;
        }
      },
    },
      draft && h("p", { class: "notes", role: "status" }, "저장하지 않았던 글을 되살렸습니다."),
      conflict, presence,
      h("label", {}, "번역", body), h("label", {}, "주석", notes), reason, status,
      h("div", { class: "meta" }, submit, cancel, reload, h("small", {}, "Ctrl+Enter로 저장")));
    box.replaceChildren(form);
    pulse();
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
            h("div", { class: "meta" }, h("span", { class: statusOf(rev)[1] }, statusOf(rev)[0]), h("span", {}, who(rev)),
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
