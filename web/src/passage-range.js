import { allRows, movedRef } from "./data.js";
import { h, rowLink } from "./dom.js";
import { downloadStructured } from "./export.js";
import { openReaderDialog } from "./reader-dialog.js";
import { selectPassageRange } from "./references.js";
import { statusOf, who } from "./state.js";

function citation(work, rows) {
  const { ref: start } = rows[0];
  const { ref: end } = rows.at(-1);
  const address = new URL(rowLink(work.slug, start), location.href).href;
  return [
    `${work.author_ko}, 『${work.title_ko}』 ${start === end ? start : `${start}–${end}`}`,
    ...rows.map((row) => [`[${row.ref}] ${row.text}`, row.rev
      && `${row.rev.body} (번역 ${who(row.rev)} · ${statusOf(row.rev)[0]})`]
      .filter(Boolean).join("\n")),
    work.source_url && `원전 출처 ${work.source_url}`,
    work.license && `원문 라이선스 ${work.license}`,
    "Lykeion 번역 · CC BY-SA 4.0",
    address,
  ].filter(Boolean).join("\n\n");
}

export function passageRangeButton(work, passages) {
  const open = h("button", { type: "button", "aria-haspopup": "dialog" }, "구간 인용·내보내기");
  open.addEventListener("click", () => {
    const start = h("input", { value: passages[0]?.ref, required: true, autocomplete: "off" });
    const end = h("input", { value: passages.at(-1)?.ref, required: true, autocomplete: "off" });
    const messages = h("p", { role: "status" });
    const result = h("textarea", { readonly: true, rows: 7, "aria-label": "구간 인용문", hidden: true });
    const buttons = [
      h("button", { type: "submit", value: "citation" }, "인용 복사"),
      h("button", { type: "submit", value: "csv" }, "CSV"),
      h("button", { type: "submit", value: "json" }, "JSON"),
    ];
    const dialog = h("dialog", { class: "reader-dialog", "aria-label": "구간 인용·내보내기" });
    const form = h("form", {
      onsubmit: async (event) => {
        event.preventDefault();
        if (buttons[0].disabled) return;
        const format = event.submitter?.value ?? "citation";
        const bounds = [start.value, end.value];
        buttons.forEach((button) => { button.disabled = true; });
        result.hidden = true;
        messages.textContent = "구간을 불러오는 중입니다.";
        try {
          const [{ rows }, ...refs] = await Promise.all([
            allRows(work.slug, { attribution: format === "citation" }), ...bounds.map((ref) => movedRef(work.slug, ref)),
          ]);
          if (!dialog.isConnected || !dialog.open) return;
          const selected = selectPassageRange(rows, ...refs);
          messages.textContent = `${selected.length}줄을 선택했습니다.`;
          if (format !== "citation") {
            downloadStructured(work, selected, format);
          } else {
            result.value = citation(work, selected);
            result.hidden = false;
            try {
              await navigator.clipboard.writeText(result.value);
              messages.textContent = `${selected.length}줄의 인용문을 복사했습니다.`;
            } catch {
              result.select();
              messages.textContent = "아래 인용문을 직접 복사해 주세요.";
            }
          }
        } catch (error) {
          messages.textContent = error.message;
        } finally {
          buttons.forEach((button) => { button.disabled = false; });
        }
      },
    },
    h("div", { class: "jump" }, h("label", {}, "시작 번호 ", start), h("label", {}, "끝 번호 ", end)),
    h("p", { class: "notes" }, "절 번호만 입력하면 절 전체를 포함합니다. 특정 문장은 17a#2처럼 입력하세요."),
    h("div", { class: "toolbar" }, buttons, h("button", { type: "button", onclick: () => dialog.close() }, "닫기")),
    messages, result);
    dialog.append(form);
    open.after(dialog);
    openReaderDialog(dialog, open, start);
    dialog.addEventListener("close", () => dialog.remove(), { once: true });
  });
  return open;
}
