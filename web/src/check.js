// 용어 점검: 표기집의 "피할 표기"가 남아 있는 줄을 모아 보여 준다. 자동으로 바꾸지 않는다.
import { allRows, listGlossary, listWorks } from "./data.js";
import { h, refLabel, rowLink } from "./dom.js";
import { createTermCheck } from "./check-results.js";
export { variants, misused } from "./check-results.js";

// 작품이 늘어도 한 번에 선택한 작품만 요청한다. 늦게 도착한 이전 응답은 무시한다.
export async function checkView() {
  const results = h("div", { class: "term-check-results", "aria-busy": "false" });
  const status = h("p", { class: "notes", role: "status" });
  const pick = h("select", { "aria-label": "점검할 작품", disabled: true });
  const retry = h("button", { type: "button", disabled: true }, "다시 점검");
  let terms = [];
  let works = [];
  let ready = false;
  let preparing = false;

  const run = createTermCheck(allRows, ({ status: phase, work, wanted, found }) => {
    const busy = phase === "loading";
    results.setAttribute("aria-busy", String(busy));
    retry.disabled = busy;
    if (busy) {
      status.textContent = `${work.title_ko} · 용어 점검 중입니다.`;
      results.replaceChildren();
      return;
    }
    if (phase === "failed") {
      status.textContent = `${work.title_ko} · 점검할 본문을 불러오지 못했습니다. 다시 점검해 주세요.`;
      results.replaceChildren();
      return;
    }
    const issueCount = found.reduce((count, f) => count + f.issues.length, 0);
    status.textContent = wanted.length === 0
      ? `${work.title_ko} · 점검하려면 표기집 항목에 피할 표기를 적으세요.`
      : `${work.title_ko} · 피할 표기가 들어 있는 줄 ${found.length}곳 · 표기 문제 ${issueCount}건`;
    results.replaceChildren(...(found.length
      ? [h("ul", { class: "recent" }, found.map(({ row, issues }) => h("li", {},
        h("a", { href: rowLink(work.slug, row.ref) }, `${work.title_ko} ${refLabel(row.ref)}`),
        h("p", { class: "body" }, row.rev.body),
        ...issues.map(({ term, bad }) => h("p", { class: "notes" }, `${bad.join(", ")} → ${term.korean} (${term.term})`)))))]
      : wanted.length > 0 ? [h("p", {}, "등록된 피할 표기가 발견되지 않았습니다.")] : []));
  });

  function show() {
    const work = works.find(w => w.slug === pick.value);
    if (work) return run(work, terms);
  }

  async function prepare() {
    if (preparing) return;
    preparing = true;
    pick.disabled = true;
    retry.disabled = true;
    results.setAttribute("aria-busy", "true");
    status.textContent = "표기집과 작품 목록을 불러오는 중입니다.";
    results.replaceChildren();
    try {
      [terms, works] = await Promise.all([listGlossary(), listWorks()]);
      ready = true;
      pick.replaceChildren(...works.map(w => h("option", { value: w.slug }, w.title_ko)));
      pick.disabled = !works.length;
      if (!works.length) {
        status.textContent = "점검할 작품이 없습니다.";
        results.setAttribute("aria-busy", "false");
        retry.disabled = false;
        return;
      }
      // 목록을 화면에 표시한 뒤 본문이 도착할 때까지도 다른 작품을 선택할 수 있다.
      show();
    } catch {
      ready = false;
      status.textContent = "표기집 또는 작품 목록을 불러오지 못했습니다. 다시 점검해 주세요.";
      results.setAttribute("aria-busy", "false");
      retry.disabled = false;
    } finally {
      preparing = false;
    }
  }

  pick.addEventListener("change", show);
  retry.addEventListener("click", () => ready && works.length ? show() : prepare());
  await prepare();
  return [h("p", {}, h("a", { href: "#/glossary" }, "← 표기집")), h("h1", {}, "용어 점검"),
    h("p", {}, "자동으로 바꾸지 않습니다. 줄을 열어 문맥을 보고 고치세요."),
    h("div", { class: "jump search" }, pick, retry), status, results];
}
