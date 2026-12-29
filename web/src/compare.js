import { allRows, loadWork, movedRef, PAGE_SIZE } from "./data.js";
import { h, rowLink } from "./dom.js";
import { findRow } from "./references.js";
import { statusBadge } from "./state.js";

export function passageAddress(input) {
  const hash = input.trim().split("#").slice(1).join("#");
  const [, slugPart, refPart] = /^\/(?:w|read)\/([^/]+)\/at\/([^/]+)$/.exec(hash) ?? [];
  if (!slugPart || !refPart) return null;
  try {
    const slug = decodeURIComponent(slugPart);
    const ref = decodeURIComponent(refPart);
    return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) && ref.trim() && ref.length <= 100 ? { slug, ref } : null;
  } catch { return null; }
}

async function passageCard({ slug, ref }, label) {
  const { rows } = await allRows(slug, { textOnly: true });
  const target = findRow(rows, await movedRef(slug, ref));
  if (!target) throw new Error("이 판본 번호를 찾을 수 없습니다.");
  const { work, passages } = await loadWork(slug, Math.ceil(target.seq / PAGE_SIZE));
  const row = passages.find((p) => p.ref === target.ref);
  if (!row) throw new Error("현재 본문에서 이 줄을 찾을 수 없습니다.");
  return h("article", { class: "proposal-card" },
    h("h2", {}, `${label} · ${work.title_ko}`),
    h("p", { class: "notes" }, `${work.author_ko} · ${row.ref}`),
    h("h3", {}, "원문"), h("p", { lang: work.lang, class: "original proposal-diff" }, row.text),
    h("h3", {}, "번역"), statusBadge(row.rev),
    row.rev && h("p", { class: "body proposal-diff" }, row.rev.body),
    h("a", { href: rowLink(slug, row.ref) }, "본문에서 열기"));
}

export async function compareView(first = "", second = "") {
  const inputs = [first, second].map((value) => h("input", {
    required: true, maxlength: 2000, value, inputmode: "url", autocomplete: "off",
    placeholder: "본문 줄 주소 붙여넣기",
  }));
  const status = h("p", { class: "notes", role: "status" });
  const form = h("form", { class: "jump compare-form", onsubmit(event) {
    event.preventDefault();
    const links = inputs.map((input) => passageAddress(input.value));
    if (links.some((link) => !link)) {
      status.textContent = "비교할 두 본문 줄의 주소를 입력해 주세요. 줄 번호를 누르면 주소를 복사할 수 있습니다.";
      return;
    }
    const fields = links.map(({ slug, ref }) => encodeURIComponent(rowLink(slug, ref)));
    location.hash = `#/compare/${fields.join("/")}`;
  } },
  inputs.map((input, index) => h("label", {}, index === 0 ? "첫 구절 " : "둘째 구절 ", input)),
  h("button", { type: "submit" }, "나란히 보기"));
  const head = [h("h1", {}, "구절 비교"), form, status];
  if (!first && !second) return head;

  const links = [passageAddress(first), passageAddress(second)];
  if (links.some((link) => !link)) {
    status.textContent = "비교 주소가 올바르지 않습니다. 본문에서 복사한 줄 주소 두 개를 입력해 주세요.";
    return head;
  }
  const labels = ["첫 구절", "둘째 구절"];
  const cards = await Promise.allSettled(links.map((link, i) => passageCard(link, labels[i])));
  return [...head, h("div", { class: "proposal-grid passage-comparison" }, cards.map((card, i) =>
    card.status === "fulfilled" ? card.value : h("article", { class: "proposal-card" },
      h("h2", {}, labels[i]), h("p", { class: "error" }, "구절을 불러오지 못했습니다. 번호와 연결 상태를 확인해 주세요."))))];
}
