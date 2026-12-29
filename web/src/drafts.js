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
  if (!owner) return false;
  try {
    localStorage.setItem(key(passageId, owner), JSON.stringify(draft));
    return true;
  } catch {
    // 저장 공간이 없으면 임시 보관만 건너뛴다.
    return false;
  }
}

const bulkKey = (slug, firstRef, owner) => `lyceum.bulk-draft.${owner}.${slug}.${firstRef}`;

export function readBulkDraft(slug, firstRef, owner) {
  if (!slug || !firstRef || !owner) return null;
  try {
    const draft = JSON.parse(localStorage.getItem(bulkKey(slug, firstRef, owner)));
    if (typeof draft?.first === "string" && Array.isArray(draft.rows)) return draft;
  } catch { /* 읽을 수 없는 임시 저장은 건너뛴다. */ }
  return null;
}

export function writeBulkDraft(slug, firstRef, owner, draft, previous = null) {
  if (!slug || !firstRef || !owner) return false;
  const storageKey = bulkKey(slug, firstRef, owner);
  try {
    // 저장 응답이나 닫기 동작이 다른 탭의 새 입력을 덮거나 지우지 않는다.
    if (previous && previous !== localStorage.getItem(storageKey)) return false;
    if (!draft) localStorage.removeItem(storageKey);
    else localStorage.setItem(storageKey, JSON.stringify(draft));
    return true;
  } catch { /* 입력은 현재 편집 화면에 남는다. */ }
  return false;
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
