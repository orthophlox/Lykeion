// 본문 읽기 도구: 행 바로가기, 고유 링크, 운율 표시, 여러 줄 편집, 내보내기.
import { bulkEditor } from "./bulk.js";
import { allRows, db, meterRows, movedRef } from "./data.js";
import { visible } from "./layout.js";
import { continuesRef, h, refLabel, rowLink, toast } from "./dom.js";
import { downloadEpub } from "./export.js";
import { openReadingPrefs } from "./prefs.js";
import { findRow } from "./references.js";
import { passageRangeButton } from "./passage-range.js";
import { openReaderDialog } from "./reader-dialog.js";
import { canEdit, state } from "./state.js";

// 목차와 본문도 같은 번호 찾기 규칙을 쓴다.
export { findRow } from "./references.js";

// 줄 번호. 누르면 그 줄의 주소를 복사하고 그 줄로 간다.
// top: 쪽의 첫 줄. 앞 줄이 보이지 않으므로 절 번호를 함께 적는다.
export function permalink(slug, ref, top = false) {
  const part = ref.split("#")[1] ?? "1";
  const n = Number.parseInt(part, 10);
  // 줄을 나눠 생긴 "원래번호+1"은 앞 줄에 이어지는 줄이다.
  const more = n > 1 || ref.includes("+");
  return h("a", {
    class: more && !top ? "ref sentence" : "ref", href: rowLink(slug, ref), title: `${refLabel(ref)} · 이 줄의 주소 복사`,
    "aria-label": refLabel(ref),
    onclick: () => navigator.clipboard?.writeText(new URL(rowLink(slug, ref), location.href).href)
      .then(() => toast("줄 주소를 복사했습니다."), () => {}),
  }, more && !top ? (continuesRef(ref) ? "·" : ref.includes("#") ? part : refLabel(ref)) : refLabel(ref));
}

function jumpForm(slug, href, done = () => {}) {
  const input = h("input", { placeholder: "행·절 (예: 17a)", "aria-label": "행 또는 절 번호" });
  const submit = h("button", { type: "submit" }, "이동");
  const status = h("span", { class: "notes", role: "status", hidden: true });
  const message = (text) => {
    status.hidden = false;
    status.textContent = text;
  };
  const form = h("form", {
    class: "jump",
    onsubmit: async (event) => {
      event.preventDefault();
      if (submit.disabled) return;
      input.disabled = submit.disabled = true;
      message("행·절 번호를 찾는 중입니다.");
      try {
        const wanted = await movedRef(slug, input.value);
        const found = findRow((await allRows(slug, { textOnly: true })).rows, wanted);
        if (!form.isConnected) return;
        if (found) {
          status.hidden = true;
          done();
          location.hash = href(found.ref);
        } else message("그 번호의 줄이 없습니다. 번호를 확인해 주세요.");
      } catch (error) {
        if (form.isConnected) message(`행·절을 찾지 못했습니다: ${error.message}`);
      } finally {
        input.disabled = submit.disabled = false;
      }
    },
  }, input, submit, status);
  return form;
}

export function readingTools(work, { list, toc, jump = true, href = ref => rowLink(work.slug, ref) }) {
  const mainJump = jump ? jumpForm(work.slug, href) : null;
  mainJump?.classList.add("reader-desktop-jump");
  const mobileJump = jump && h("button", { type: "button", class: "reader-mobile", "aria-haspopup": "dialog",
    onclick: () => openReaderDialog(dialog, mobileJump, dialog.querySelector("input")) }, "행·절 이동");
  const dialog = jump && h("dialog", { class: "reader-dialog", "aria-label": "행·절 이동" },
    h("h2", {}, "행·절 이동"),
    jumpForm(work.slug, href, () => dialog.close()),
    h("button", { type: "button", onclick: () => dialog.close() }, "닫기"));
  const prefs = h("button", { type: "button", class: "reader-mobile", "aria-label": "본문 읽기 설정",
    "aria-haspopup": "dialog", onclick: () => openReadingPrefs(prefs) }, "읽기 설정");
  const key = `lyceum.reviewed-only.${work.slug}`;
  let reviewed = false;
  try { reviewed = localStorage.getItem(key) === "1"; } catch { /* 현재 화면에서는 적용할 수 있다. */ }
  const filter = h("button", { type: "button", onclick: () => {
    reviewed = !reviewed;
    try { localStorage.setItem(key, reviewed ? "1" : "0"); } catch { /* 화면에만 적용한다. */ }
    apply();
  } }, "검토 완료만");
  const announce = h("span", { class: "sr-only", role: "status" });
  const apply = () => {
    filter.setAttribute("aria-pressed", String(reviewed));
    list.classList.toggle("reviewed-only", reviewed);
    announce.textContent = reviewed ? "검토 완료 번역만 표시합니다." : "모든 번역을 표시합니다.";
  };
  apply();
  return h("nav", { class: "toolbar reader-quick no-print", "aria-label": "본문 읽기 도구" },
    mainJump, mobileJump, dialog, toc, prefs, filter, announce);
}

// 켜고 끄는 버튼. 편집 중인 글이 사라지지 않도록 다시 그리지 않고 클래스만 바꾼다.
function toggle(name, label, target) {
  const key = `lyceum.${name}`;
  let on = localStorage.getItem(key) === "1";
  const button = h("button", { type: "button" }, label);
  const apply = () => {
    button.setAttribute("aria-pressed", String(on));
    target.classList.toggle(`show-${name}`, on);
  };
  button.addEventListener("click", () => {
    on = !on;
    localStorage.setItem(key, on ? "1" : "0");
    apply();
  });
  apply();
  return button;
}

export async function extras(slug) {
  return { meter: await meterRows(slug) };
}

// 운율: 음절 위에 장(—)·단(⏑) 표시, | 운각 경계, ‖ 중간 휴지.
export function meterLine(marks) {
  return h("p", { class: "meter", title: "기계 분석한 운율이므로 틀릴 수 있습니다" },
    marks.map(([text, mark]) => (text === "|" || text === "‖"
      ? h("span", { class: "foot" }, text)
      : h("ruby", {}, text, h("rt", {}, mark)))));
}

// 지금 보는 줄 뒤의 첫 미번역 줄로 간다. 끝까지 없으면 처음부터 다시 찾는다.
async function nextEmpty(slug) {
  const { rows } = await allRows(slug);
  const here = document.querySelector(".line.target")
    ?? [...document.querySelectorAll(".rows article")].find((a) => a.getBoundingClientRect().bottom > 40);
  const at = rows.findIndex((r) => r.ref === here?.dataset.ref);
  // 처음 누를 때는 지금 줄도 후보다. 이미 옮겨 온 줄(.target)에서는 그 다음부터 찾는다.
  const from = here?.classList.contains("target") ? at + 1 : Math.max(at, 0);
  const found = [...rows.slice(from), ...rows.slice(0, from)].find((r) => !r.rev);
  if (!found) return alert("빈 줄이 없습니다.");
  const hash = rowLink(slug, found.ref);
  if (location.hash === hash) document.querySelector(".line.target")?.scrollIntoView({ block: "center" });
  else location.hash = hash;
}

export function toolbar({ work, passages, list, meter, toc }) {
  const slug = work.slug;
  const epub = h("button", {
    type: "button",
    onclick: async () => {
      epub.disabled = true;
      try {
        await downloadEpub(slug);
      } catch (error) {
        alert(`내보내지 못했습니다: ${error.message}`);
      }
      epub.disabled = false;
    },
  }, "EPUB");
  // 순서와 표시 여부는 관리자가 정한다(layout.js의 ITEMS.tools와 이름이 같아야 한다).
  const tools = {
    next: () => (!db || canEdit()) && h("button", { type: "button", onclick: () => nextEmpty(slug).catch((error) => alert(`찾지 못했습니다: ${error.message}`)) }, "다음 빈 줄"),
    meter: () => meter && toggle("meter", "운율", list),
    bulk: () => state.user && canEdit() && h("button", { type: "button", onclick: () => bulkEditor(list, passages, work) }, "여러 줄 편집"),
    reading: () => h("a", { href: `#/reading/${encodeURIComponent(slug)}` }, "국역본·읽을거리"),
    range: () => passages.length > 0 && passageRangeButton(work, passages),
    print: () => h("a", { href: `#/print/${encodeURIComponent(slug)}` }, "PDF (인쇄)"),
    epub: () => epub,
  };
  // 숨긴 버튼은 만들지 않으므로, 숨긴 토글(운율)은 꺼진 상태가 된다.
  // 바로가기는 첫 줄에, 편집·내보내기 등은 함께 접어 둘 수 있게 한다.
  const build = (ids) => ids.map((id) => tools[id]()).filter(Boolean);
  const shown = visible("tools");
  const secondary = build(shown.filter(id => id !== "jump"));
  return [
    readingTools(work, { list, toc, jump: shown.includes("jump") }),
    secondary.length > 0 && h("details", { class: "reader-secondary no-print", open: !matchMedia("(max-width:48rem)").matches },
      h("summary", {}, "더 많은 본문 도구"), h("div", { class: "toolbar" }, secondary)),
  ];
}
