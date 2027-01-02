import { suggestions, highlightPassage } from "./find-tools.js";
import { librarySearch } from "./library-search.js";
// 전문 검색. 원문은 악센트·숨표·대소문자를 무시하고 찾고, 번역은 그대로 찾는다.
// 낱말 하나를 찾으면 사전 항목(dictionary.js)을 본문 결과 위에 함께 보인다.
// 주소: #/search/<말>[/<범위>[/<대상>]]. 범위는 작품 slug 또는 "@저자".
import { candidates, fold, loadOriginalIndex, matchRanges } from "./original-index.js";
import { editedForSearch, allRows, listWorks, searchTranslations } from "./data.js";
import { state } from "./state.js";
import { lookup } from "./dictionary.js";
import { h, refLabel, rowLink } from "./dom.js";

// 정적 원문은 data.js가 재사용한다. DB에서 새로 읽은 행은 항상 새로 정규화한다.
const normalized = new WeakMap();
function searchable(row) {
  if (!normalized.has(row)) normalized.set(row, fold(row.text));
  return normalized.get(row);
}

const STEP = 100;   // 한 번에 보이는 결과 수
const PARALLEL = 8; // 한꺼번에 받는 원문 파일 수

export { fold };

// 작품 순서를 지키며 몇 개씩 나눠 받는다. limit을 채우거나 화면을 떠나면 그만둔다.
async function searchOriginal(query, works, limit, progress) {
  const needle = fold(query);
  const found = [];
  let failed = 0;
  if (!needle) return { rows: found, failed };
  if (needle.length >= 3 && works.length > 3) {
    try {
      const [index, edited] = await Promise.all([loadOriginalIndex(), editedForSearch()]);
      works = candidates(works, needle, index, edited);
    } catch { /* 색인 생성 전 배포본과 네트워크 오류는 기존 전수 검색으로 처리 */ }
  }
  for (let i = 0; i < works.length && found.length < limit; i += PARALLEL) {
    if (!progress(i, works.length)) break;
    // 한 작품의 오류가 이미 찾은 결과나 같은 묶음의 다른 작품을 가리지 않게 한다.
    const batch = await Promise.allSettled(works.slice(i, i + PARALLEL).map(async ({ slug }) => {
      const { rows } = await allRows(slug, { textOnly: true });
      const matches = [];
      for (const row of rows) {
        if (searchable(row).includes(needle)) matches.push({ slug, ref: row.ref, text: row.text });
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

// 결과 본문은 보관하지 않는다. 현재 탭에서 마지막으로 연 결과 묶음의 주소만 사용한다.
let trail, pending;
const normalClick = event => event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey;

export function enterSearchLink() {
  const next = pending;
  pending = null;
  if (next?.href !== location.hash) return;
  try { history.replaceState({ ...history.state, ...next.data }, ""); }
  catch { /* 브라우저 기록을 쓸 수 없어도 본문은 연다. */ }
}

export function resultNavigation(article) {
  const position = history.state?.searchHit;
  if (!trail || trail.owner !== state.user?.id || position?.id !== trail.id ||
      trail.links[position.index] !== location.hash) return null;
  const { index } = position;
  const original = trail.kind === "original";
  highlightPassage(article.querySelector(original ? ".original" : ".translation .body"), trail.query, original);
  const { links, hash, id, kind, limit } = trail;
  function link(href, label, data) {
    return href && h("a", { href, onclick: event => {
      if (normalClick(event)) pending = { href, data };
    } }, label);
  }
  return h("nav", { class: "search-hits no-print", "aria-label": "검색 결과 이동" },
    link(links[index - 1], "← 이전 결과", { searchHit: { id, index: index - 1 } }),
    link(hash, "검색 목록", { searchReturn: { hash, href: links[index], kind, limit } }),
    h("span", {}, (kind === "original" ? "원문 " : "번역 ") + (index + 1) + " / " + links.length),
    link(links[index + 1], "다음 결과 →", { searchHit: { id, index: index + 1 } }));
}

export async function searchView(query, scope = "", target = "") {
  const includeOriginal = !target || target === "original";
  const includeTranslation = !target || target === "translation";
  const works = await listWorks();
  const title = new Map(works.map((w) => [w.slug, w.title_ko]));
  const authors = [...new Set(works.map((w) => w.author_ko))];
  const within = scope.startsWith("@") ? works.filter((w) => w.author_ko === scope.slice(1))
    : scope ? works.filter((w) => w.slug === scope) : works;

  const input = h("input", { placeholder: "저자, 작품명, 개념 또는 본문", "aria-label": "검색어", maxlength: 100 });
  input.value = query;
  const where = h("select", { "aria-label": "찾을 범위" }, h("option", { value: "" }, "전체 작품"),
    authors.map((author) => h("optgroup", { label: author }, h("option", { value: `@${author}` }, `${author} 전체`),
      works.filter((w) => w.author_ko === author).map((w) => h("option", { value: w.slug }, w.title_ko)))));
  where.value = scope;
  const what = h("select", { "aria-label": "검색 대상" },
    h("option", { value: "" }, "통합 검색"),
    h("option", { value: "catalog" }, "저자·작품만"),
    h("option", { value: "concepts" }, "철학 사전만"),
    h("option", { value: "resources" }, "참고문헌만"),
    h("option", { value: "original" }, "원문만"),
    h("option", { value: "translation" }, "번역만"));
  what.value = includeOriginal && includeTranslation ? "" : target;
  const address = () => {
    const parts = [input.value.trim()];
    if (where.value || what.value) parts.push(where.value);
    if (what.value) parts.push(what.value);
    return `#/search/${parts.map(encodeURIComponent).join("/")}`;
  };
  const applyFilter = () => { if (input.value.trim()) location.hash = address(); };
  where.addEventListener("change", applyFilter);
  what.addEventListener("change", applyFilter);
  const form = h("form", {
    class: "jump search",
    onsubmit: (event) => { event.preventDefault(); location.hash = address(); },
  }, input, where, what, h("button", { type: "submit" }, "검색"));
  const hints = suggestions(input, within, q => {
    const parts = [q];
    if (where.value || what.value) parts.push(where.value);
    if (what.value) parts.push(what.value);
    return "#/search/" + parts.map(encodeURIComponent).join("/");
  }, Boolean(query));
  const head = [h("nav", { class: "crumbs", "aria-label": "현재 경로" },
    h("a", { href: "#/" }, "작품"), " › ", h("a", { href: "#/search" }, "통합 검색"),
    scope && " › " + (where.selectedOptions[0]?.textContent || scope), query && " › " + query),
    h("h1", {}, "검색·사전"), form, hints];
  // 공유 브라우저를 고려해 현재 탭에만 보관한다.
  try {
    const key = "lykeion.search.v1" + (state.user ? "." + state.user.id : "");
    const recent = JSON.parse(sessionStorage.getItem(key) || "[]").filter(r => typeof r?.label === "string" && typeof r.href === "string" && r.href.startsWith("#/search/"));
    const history = query ? [{ label: query, href: address() }, ...recent.filter(item => item.href !== address())].slice(0, 10) : recent;
    sessionStorage.setItem(key, JSON.stringify(history));
    if (history.length) {
      const details = h("details", {}, h("summary", {}, "이 탭의 최근 검색"),
        h("ul", {}, history.filter(item => item.href.startsWith("#/search/")).map(item =>
          h("li", {}, h("a", { href: item.href }, item.label)))),
        h("button", { onclick: () => { sessionStorage.removeItem(key); details.remove(); } }, "검색 기록 지우기"));
      head.push(details);
    }
  } catch { /* 저장소를 막은 브라우저에서도 검색은 계속한다. */ }
  if (!query) {
    return [...head, h("p", { class: "notes" },
      "저자, 작품명, 원문, 번역, 철학 사전, 참고문헌을 함께 찾습니다. 로그인 후 낱말 하나를 적으면 악센트 없이도 형태 분석과 LSJ 등 원어 사전 항목을 볼 수 있습니다.")];
  }

  const library = librarySearch(query, scope, within, target);
  if (!includeOriginal && !includeTranslation) return [...head, ...library];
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
  // 뒤로 가기에서만 현재 검색 기록의 결과 위치를 되살린다.
  const saved = history.state?.searchReturn;
  let resume = saved?.hash === location.hash ? saved : null;
  let limit = Number.isSafeInteger(resume?.limit) && resume.limit >= STEP ? resume.limit : STEP;
  function remember(event, kind) {
    if (!normalClick(event)) return;
    const list = kind === "original" ? originalList : translationList;
    const anchors = [...list.querySelectorAll("a")];
    const id = (trail?.id ?? 0) + 1;
    trail = { query, id, owner: state.user?.id, hash: location.hash, kind, limit,
      links: anchors.map(a => a.getAttribute("href")) };
    const href = event.currentTarget.getAttribute("href");
    pending = { href, data: { searchHit: { id, index: anchors.indexOf(event.currentTarget) } } };
    try {
      history.replaceState({ ...history.state, searchReturn: { hash: location.hash, href, kind, limit } }, "");
    } catch { /* 기록이 차단되어도 링크는 열린다. */ }
  }
  function highlighted(text, original) {
    const nodes = [];
    let from = 0;
    for (const [start, end] of matchRanges(text, query, original)) {
      nodes.push(text.slice(from, start), h("mark", {}, text.slice(start, end)));
      from = end;
    }
    return [...nodes, text.slice(from)];
  }
  const renderRows = (list, rows, className) => list.replaceChildren(...rows.slice(0, limit).map((r) => h("li", {},
    h("a", { href: rowLink(r.slug, r.ref), onclick: event => remember(event, className) }, `${title.get(r.slug) ?? r.slug} ${refLabel(r.ref)}`),
    h("p", { class: className }, highlighted(r.text, className === "original")))));
  const run = async () => {
    more.hidden = retry.hidden = true;
    // 결과가 화면에 붙기 전에 시작하므로, 주소가 바뀌었는지로 떠났는지를 안다.
    const started = location.hash;
    const here = () => location.hash === started;
    try {
      // 선택한 대상만 검색한다. 한쪽 실패가 다른 쪽 결과를 가리지 않게 한다.
      const results = await Promise.allSettled([
        includeOriginal ? searchOriginal(query, within, limit + 1, (done, total) => {
          if (here()) status.textContent = `원문 검색 중… ${done}/${total}개 작품`;
          return here();
        }) : null,
        includeTranslation && (!scope || within.length)
          ? searchTranslations(query, scope ? within.map((w) => w.slug) : null, limit + 1)
          : [],
      ]);
      if (!here()) return;
      const originalResult = results[0].status === "fulfilled" ? results[0].value : null;
      const original = originalResult?.rows ?? [];
      const translations = results[1].status === "fulfilled" ? results[1].value : [];
      if (includeOriginal) renderRows(originalList, original, "original");
      if (includeTranslation) renderRows(translationList, translations, "body");
      if (resume) {
        const list = resume.kind === "original" ? originalList : translationList;
        const link = [...list.querySelectorAll("a")].find(a => a.getAttribute("href") === resume.href);
        if (link) {
          resume = null;
          requestAnimationFrame(() => {
            if (!here() || !link.isConnected || document.activeElement !== document.body) return;
            link.focus({ preventScroll: true });
            link.scrollIntoView({ block: "center" });
          });
        }
      }
      const originalRest = original.length > limit;
      const translationRest = translations.length > limit;
      const failures = [
        includeOriginal && !originalResult ? "원문 검색 실패" : originalResult?.failed ? `원문 ${originalResult.failed}개 작품을 불러오지 못했습니다` : "",
        results[1].status === "rejected" ? "번역 검색 실패" : "",
      ].filter(Boolean);
      status.textContent = [
        includeOriginal && `원문 ${Math.min(original.length, limit)}줄`,
        includeTranslation && `번역 ${Math.min(translations.length, limit)}줄`,
        ...failures,
      ].filter(Boolean).join(" · ");
      more.hidden = !(originalRest || translationRest);
      retry.hidden = !failures.length;
    } catch (error) {
      status.textContent = `찾지 못했습니다: ${error.message}`;
      retry.hidden = false;
    }
  };
  more.addEventListener("click", () => { limit += STEP; status.textContent = "찾는 중…"; run(); });
  retry.addEventListener("click", () => { status.textContent = "찾는 중…"; run(); });
  run();
  return [...head, ...library, dictionary,
    ...(includeOriginal ? [h("h2", {}, "원문"), originalList] : []),
    ...(includeTranslation ? [h("h2", {}, "번역"), translationList] : []),
    status, more, retry];
}
