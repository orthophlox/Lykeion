// 줄 옆의 단추: 인용 복사, 훼손 신고.
import { db, reportLine } from "./data.js";
import { h } from "./dom.js";
import { explain } from "./messages.js";
import { citation } from "./revision-citation.js";
import { can, state } from "./state.js";

export { citation } from "./revision-citation.js";

export function citeButton(work, p) {
  const button = h("button", {
    type: "button", class: "talk",
    onclick: async () => {
      try {
        await navigator.clipboard.writeText(citation(work, p));
        button.textContent = "복사됨";
        setTimeout(() => { button.textContent = "인용"; }, 1500);
      } catch {
        prompt("복사해서 쓰세요", citation(work, p));
      }
    },
  }, "인용");
  return button;
}

export function reportButton(p) {
  if (!db || !state.user || !can("report")) return null;
  return h("button", {
    type: "button", class: "talk",
    onclick: async () => {
      const reason = prompt("무엇이 문제인가요? 관리자에게만 보입니다.");
      if (!reason?.trim()) return;
      try {
        await reportLine(p.id, reason.slice(0, 500));
        alert("관리자에게 알렸습니다.");
      } catch (error) {
        alert(explain(error, "신고하지 못했습니다"));
      }
    },
  }, "신고");
}
