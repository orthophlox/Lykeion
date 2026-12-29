// 전문 검색. 원문은 악센트·숨표·대소문자를 무시하고 찾고, 번역은 그대로 찾는다.
// 낱말 하나를 찾으면 사전 항목(dictionary.js)을 본문 결과 위에 함께 보인다.
// 주소: #/search/<말>[/<범위>[/<대상>]]. 범위는 작품 slug 또는 "@저자".
import { allRows, listWorks, searchTranslations } from "./data.js";
import { lookup } from "./dictionary.js";
import { h, refLabel, rowLink } from "./dom.js";
import { fold, searchExcerpt } from "./search-excerpt.js";
import { statusBadge } from "./state.js";

const STEP = 100;   // 한 번에 보이는 결과 수
const PARALLEL = 8; // 한꺼번에 받는 원문 파일 수

const savedKey = "lykeionSearch";
let returnSnapshot = null;
const contextText = (line) => {
  if (!line) return "";
  const text = line.text.trim();
  return text.length > 100 ? `${text.slice(0, 100)}…` : text;
};

// 작품 순서를 지키며 몇 개씩 나눠 받는다. limit을 채우거나 화면을 떠나면 그만둔다.
async function searchOriginal(query, works, limit, progress) {
  const needle = fold(query);
  const found = [];
  let failed = 0;
  if (!needle) return { rows: found, failed };
  for (let i = 0; i < works.length && found.length < limit; i += PARALLEL) {
    if (!progress(i)) break;
    // 한 작품의 오류가 이미 찾은 결과나 같은 묶음의 다른 작품을 가리지 않게 한다.
    const batch = await Promise.allSettled(works.slice(i, i + PARALLEL).map(async ({ slug }) => {
      const { rows } = await allRows(slug, { textOnly: true });
      const matches = [];
      for (const [i, row] of rows.entries()) {
        if (fold(row.text).includes(needle)) matches.push({
          slug, ref: row.ref, text: row.text, previous: contextText(rows[i - 1]), next: contextText(rows[i + 1]),
        });
        if (matches.length >= limit) break;
      }
      return matches;
    }));
    for (const result of batch) {
      if (result.status === "rejected") failed++;
      else found.push(...result.value);
    }
  }
  return { rows: found.slice(0, limit), failed };
}

export async function searchView(query, scope = "", target = "", reviewFilter = "") {
  const entry = location.hash;
  let saved = history.state?.[savedKey];
  if (saved?.entry !== entry) saved = null;
  const includeOriginal = target !== "translation";
  const includeTranslation = target !== "original";
  const works = await listWorks();
  const title = new Map(works.map((w) => [w.slug, w.title_ko]));
  const authors = [...new Set(works.map((w) => w.author_ko))];
  const within = scope.startsWith("@") ? works.filter((w) => w.author_ko === scope.slice(1))
    : scope ? works.filter((w) => w.slug === scope) : works;

  const input = h("input", { placeholder: "그리스어·라틴어(악센트 없이 가능) 또는 한국어", "aria-label": "검색어", maxlength: 100 });
  input.value = query;
  const where = h("select", { "aria-label": "찾을 범위" }, h("option", { value: "" }, "전체 작품"),
    authors.map((author) => h("optgroup", { label: author }, h("option", { value: `@${author}` }, `${author} 전체`),
      works.filter((w) => w.author_ko === author).map((w) => h("option", { value: w.slug }, w.title_ko)))));
  where.value = scope;
  const what = h("select", { "aria-label": "검색 대상" },
    h("option", { value: "" }, "원문과 번역"),
    h("option", { value: "original" }, "원문만"),
    h("option", { value: "translation" }, "번역만"));
  what.value = includeOriginal && includeTranslation ? "" : target;
  const reviewed = h("input", { type: "checkbox", checked: reviewFilter === "reviewed", disabled: !includeTranslation });
  const address = () => {
    const parts = [input.value.trim()];
    if (where.value || what.value || reviewed.checked) parts.push(where.value);
    if (what.value || reviewed.checked) parts.push(what.value);
    if (reviewed.checked) parts.push("reviewed");
    return `#/search/${parts.map(encodeURIComponent).join("/")}`;
  };
  const applyFilter = () => { if (input.value.trim()) location.hash = address(); };
  where.addEventListener("change", applyFilter);
  what.addEventListener("change", applyFilter);
  reviewed.addEventListener("change", applyFilter);
  const form = h("form", {
    class: "jump search",
    onsubmit: (event) => { event.preventDefault(); location.hash = address(); },
  }, input, where, what, h("label", {}, reviewed, " 검토 완료 번역만"), h("button", { type: "submit" }, "검색"));
  const head = [h("h1", {}, "검색·사전"), form];
  if (!query) {
    return [...head, h("p", { class: "notes" },
      "본문의 원문과 번역을 찾습니다. 낱말 하나를 적으면(악센트 없이 가능) 형태 분석과 LSJ 등 사전 항목(영어), 표기집도 함께 보여 줍니다.")];
  }

  // 사전은 기다리지 않고 따로 채운다. 실패해도 본문 검색은 된다.
  const word = query.trim();
  const dictionary = includeOriginal && !/\s/.test(word)
    ? h("section", { class: "dictionary", "aria-label": "사전" }, h("p", { class: "lead" }, "사전을 찾는 중…"))
    : null;
  if (dictionary) {
    lookup(word).then((nodes) => dictionary.replaceChildren(h("h2", {}, "사전"), ...nodes),
      (error) => dictionary.replaceChildren(h("p", { class: "error" }, `사전을 읽지 못했습니다: ${error.message}`)));
  }

  const status = h("p", { class: "lead", role: "status" }, "찾는 중…");
  const originalList = h("ul", { class: "recent" });
  const translationList = h("ul", { class: "recent" });
  const more = h("button", { type: "button", hidden: true }, "더 보기");
  const retry = h("button", { type: "button", hidden: true }, "다시 검색");
  let limit = Number.isSafeInteger(saved?.limit) && saved.limit >= STEP ? saved.limit : STEP;
  let latestResults;
  const renderRows = (list, rows, className) => list.replaceChildren(...rows.slice(0, limit).map((r, index) => {
    const result = `${className}-${index}`;
    const href = rowLink(r.slug, r.ref);
    const { before, match, after } = searchExcerpt(r.text, query, className);
    const link = h("a", {
      href, "data-search-result": result,
      onclick: (event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        history.replaceState({ ...history.state, [savedKey]: {
          entry, limit, result, href, offset: link.getBoundingClientRect().top, y: window.scrollY,
        } }, "");
        if (latestResults) returnSnapshot = { entry, limit, results: latestResults };
      },
    }, `${title.get(r.slug) ?? r.slug} ${refLabel(r.ref)}`);
    return h("li", {}, link, className === "body" && statusBadge(r.rev),
      r.previous && h("p", { class: "notes search-context" }, r.previous),
      h("p", { class: className }, before, match && h("mark", {}, match), after),
      r.next && h("p", { class: "notes search-context" }, r.next));
  }));

  function restoreResult() {
    if (!saved) return;
    const position = saved;
    saved = null;
    requestAnimationFrame(() => {
      if (!form.isConnected || location.hash !== entry) return;
      const nextState = { ...history.state };
      delete nextState[savedKey];
      history.replaceState(nextState, "");
      const links = [...form.closest("#app").querySelectorAll("[data-search-result]")];
      const result = links.find((a) => a.dataset.searchResult === position.result && a.getAttribute("href") === position.href)
        ?? links.find((a) => a.getAttribute("href") === position.href);
      result?.focus({ preventScroll: true });
      window.scrollTo(0, result
        ? window.scrollY + result.getBoundingClientRect().top - position.offset
        : position.y);
    });
  }

  function showResults(results) {
    latestResults = results;
    const originalResult = results[0].status === "fulfilled" ? results[0].value : null;
    const original = originalResult?.rows ?? [];
    const translations = results[1].status === "fulfilled" ? results[1].value : [];
    if (includeOriginal) renderRows(originalList, original, "original");
    if (includeTranslation) renderRows(translationList, translations, "body");
    const failures = [
      includeOriginal && !originalResult ? "원문 검색 실패" : originalResult?.failed ? `원문 ${originalResult.failed}개 작품을 불러오지 못했습니다` : "",
      results[1].status === "rejected" ? "번역 검색 실패" : "",
    ].filter(Boolean);
    status.textContent = [
      includeOriginal && `원문 ${Math.min(original.length, limit)}줄`,
      includeTranslation && `번역 ${Math.min(translations.length, limit)}줄`,
      ...failures,
    ].filter(Boolean).join(" · ");
    more.hidden = !(original.length > limit || translations.length > limit);
    retry.hidden = !failures.length;
    restoreResult();
  }

  let attempt = 0;
  const run = async () => {
    const current = ++attempt;
    more.hidden = retry.hidden = true;
    // 결과가 화면에 붙기 전에 시작하므로, 주소가 바뀌었는지로 떠났는지를 안다.
    const here = () => location.hash === entry && attempt === current;
    try {
      // 선택한 대상만 검색한다. 한쪽 실패가 다른 쪽 결과를 가리지 않게 한다.
      const results = await Promise.allSettled([
        includeOriginal ? searchOriginal(query, within, limit + 1, (done) => {
          if (here()) status.textContent = `원문 검색 중… ${done}/${within.length}개 작품`;
          return here();
        }) : null,
        includeTranslation && (!scope || within.length)
          ? searchTranslations(query, scope ? within.map((w) => w.slug) : null, limit + 1, { reviewedOnly: reviewed.checked })
          : [],
      ]);
      if (!here()) return;
      showResults(results);
    } catch (error) {
      if (!here()) return;
      status.textContent = `찾지 못했습니다: ${error.message}`;
      retry.hidden = false;
    }
  };
  more.addEventListener("click", () => { limit += STEP; status.textContent = "찾는 중…"; run(); });
  retry.addEventListener("click", () => { status.textContent = "찾는 중…"; run(); });
  const snapshot = saved && returnSnapshot?.entry === entry && returnSnapshot.limit === limit ? returnSnapshot : null;
  returnSnapshot = null;
  if (snapshot) showResults(snapshot.results);
  else void run();
  return [...head, dictionary,
    ...(includeOriginal ? [h("h2", {}, "원문"), originalList] : []),
    ...(includeTranslation ? [h("h2", {}, "번역"), translationList] : []),
    status, more, retry];
}
