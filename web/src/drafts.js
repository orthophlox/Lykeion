// 저장 전 번역을 이 브라우저에 임시 보관한다. 화면이 다시 그려지거나 창을 닫아도 잃지 않는다.
// 계정별로 따로 두며, 저장하거나 "취소"하면 지운다.
import { state } from "./state.js";

const key = (passageId, owner) => `lyceum.draft.${owner}.${passageId}`;

export function readDraft(passageId, owner = state.user?.id) {
  if (!owner) return null;
  try {
    const draft = JSON.parse(localStorage.getItem(key(passageId, owner)));
    return typeof draft?.body === "string" ? draft : null;
  } catch {
    return null;
  }
}

export function writeDraft(passageId, draft, owner = state.user?.id) {
  if (!owner) return;
  try {
    localStorage.setItem(key(passageId, owner), JSON.stringify(draft));
  } catch {
    // 저장 공간이 없으면 임시 보관만 건너뛴다.
  }
}

// 저장 중 계정이 바뀌거나 다른 탭에서 글을 수정해도 다른 임시 글은 지우지 않는다.
export function dropDraft(passageId, owner = state.user?.id, expected = null) {
  if (!owner) return;
  try {
    if (expected) {
      const current = readDraft(passageId, owner);
      if (!current || ["body", "notes", "comment", "base"].some(field => current[field] !== expected[field])) return;
    }
    localStorage.removeItem(key(passageId, owner));
  } catch {
    // 브라우저 저장소 오류가 이미 성공한 DB 저장을 실패로 바꾸지 않도록 한다.
  }
}

// Ctrl+Enter(맥은 Cmd+Enter)로 저장. 한글 조합 중의 Enter는 무시한다.
export function submitOnCtrlEnter(event) {
  if (event.key !== "Enter" || !(event.ctrlKey || event.metaKey) || event.isComposing) return;
  event.preventDefault();
  event.currentTarget.requestSubmit();
}
