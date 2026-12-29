// 기본 dialog의 Tab 순환과 Esc를 사용하고, 닫을 때 실제로 연 단추로 돌아간다.
export function openReaderDialog(dialog, trigger, initialFocus) {
  if (dialog.open) return;
  dialog.addEventListener("close", () => {
    if (trigger.isConnected && trigger.getClientRects().length) trigger.focus({ preventScroll: true });
  }, { once: true });
  dialog.showModal();
  initialFocus?.focus();
}
