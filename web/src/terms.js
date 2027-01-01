// 핵심어 색인: 한 표제어가 나오는 모든 줄과 그 번역을 나란히 보아 번역어가 흔들리는 곳을 찾는다.
import { allRows, concordance, listWorks } from "./data.js";
import { h, rowLink } from "./dom.js";
import { fold } from "./original-index.js";
import { periodOf, indexedWorks, loadIndexedWorks, usageCounts } from "./term-results.js";

// 먼저 보여 줄 낱말. 다른 표제어는 검색창에 적는다.
const KEYWORDS = ["ἀρετή", "σοφία", "σοφός", "ψυχή", "θεός", "δαίμων", "δαιμόνιον", "δίκαιος", "νόμος", "ἀληθής", "φιλοσοφέω", "πόλις", "θάνατος", "ἀγαθός"];

// 표기집 화면(glossary.js)의 한 부분. query가 있으면 그 표제어가 나오는 줄을 보여 준다.
export async function concordanceSection(query) {
  const works = await listWorks();
  const input = h("input", { placeholder: "표제어 (악센트 없이 가능, 예: αρετη)", "aria-label": "표제어", maxlength: 80 });
  input.value = query;
  const link = (lemma) => h("a", { href: `#/terms/${encodeURIComponent(lemma)}`, lang: "grc" }, lemma);
  const head = [h("h2", {}, "핵심어"),
    h("p", { class: "notes" }, "표제어가 나오는 줄과 번역을 나란히 보아 번역어가 흔들리는 곳을 찾습니다."),
    h("form", { class: "jump", onsubmit: (event) => { event.preventDefault(); location.hash = `#/terms/${encodeURIComponent(input.value.trim())}`; } },
      input, h("button", { type: "submit" }, "찾기")),
    h("p", { class: "links" }, KEYWORDS.map(link))];
  if (!query) return head;

  const languages = [...new Set(works.map((w) => w.lang))];
  const indexes = await Promise.allSettled(languages.map(async lang => ({ lang, index: await concordance(lang) })));
  const unavailable = indexes.filter(result => result.status === "rejected" || !result.value.index).length;
  const indexNotice = unavailable > 0 && h("p", { class: "notes" },
    `언어별 핵심어 색인 ${unavailable}개를 불러오지 못했습니다. 다시 시도하려면 페이지를 새로고침해 주세요.`);
  let lemma, entry, lang;
  for (const result of indexes) {
    if (result.status !== "fulfilled") continue;
    const index = result.value.index;
    lemma = Object.keys(index ?? {}).find(key => fold(key) === fold(query));
    if (lemma) { entry = index[lemma]; lang = result.value.lang; break; }
  }
  if (!entry) return [...head, indexNotice, h("p", {}, unavailable > 0
    ? "읽을 수 있는 색인에서 이 표제어를 찾지 못했습니다." : "이 표제어는 본문에 없습니다.")];

  const availableWorks = indexedWorks(entry.rows, works);
  const bySlug = await loadIndexedWorks(availableWorks.map(work => work.slug), allRows);
  const names = new Map(availableWorks.map(work => [work.slug, work.title]));
  const select = h("select", { "aria-label": "핵심어 작품" }, h("option", { value: "" }, "모든 작품"),
    availableWorks.map(work => h("option", { value: work.slug },
      `${work.title}${work.author ? ` · ${work.author}` : ""} (${work.count}곳)`)));
  const reset = h("button", { type: "button" }, "필터 초기화");
  const status = h("p", { class: "notes", role: "status" });
  const retry = h("button", { type: "button", hidden: true }, "불러오지 못한 작품 다시 읽기");
  const body = h("tbody");
  const failedSlugs = () => [...bySlug].filter(([, result]) => result.failed).map(([slug]) => slug);
  let loading = false;

  function paint() {
    const selected = entry.rows.filter(([slug]) => !select.value || slug === select.value);
    const failed = failedSlugs();
    let missing = 0;
    body.replaceChildren(...selected.map(([slug, ref]) => {
      const result = bySlug.get(slug);
      const row = result?.rows?.get(ref);
      if (!row && !result?.failed) missing++;
      return h("tr", {},
        h("td", {}, h("a", { href: rowLink(slug, ref) }, `${names.get(slug) ?? slug} · ${ref}`)),
        h("td", { class: row ? "original" : "notes", lang: row ? result.work?.lang ?? lang : null },
          result?.failed ? "작품 자료를 불러오지 못했습니다." : row?.text ?? "현재 본문에 이 줄 번호가 없습니다."),
        h("td", {}, row?.rev?.body ?? "—"));
    }));
    status.textContent = [
      `제공된 용례 ${entry.rows.length}곳 중 ${selected.length}곳 표시`,
      failed.length > 0 && `${failed.length}개 작품 조회 실패`,
      missing > 0 && `${missing}곳의 줄 번호를 확인하지 못했습니다`,
      loading && "다시 불러오는 중…",
    ].filter(Boolean).join(" · ");
    reset.disabled = !select.value;
    retry.hidden = failed.length === 0;
    retry.disabled = loading;
  }

  select.addEventListener("change", paint);
  reset.addEventListener("click", () => { select.value = ""; paint(); select.focus(); });
  retry.addEventListener("click", async () => {
    if (loading) return;
    loading = true;
    paint();
    try {
      for (const [slug, result] of await loadIndexedWorks(failedSlugs(), allRows)) bySlug.set(slug, result);
    } finally {
      loading = false;
      paint();
    }
  });
  paint();

  return [...head,
    h("h3", { lang }, lemma),
    usagePanel(entry, works), translationPanel(entry, works, bySlug),
    h("p", { class: "lead" }, `${entry.total}곳${entry.total > entry.rows.length ? ` (앞의 ${entry.rows.length}곳)` : ""}. 형태 분석에 따른 것이라 틀릴 수 있습니다.`),
    entry.total > entry.rows.length && h("p", { class: "notes" }, "작품 필터는 색인에 제공된 용례에만 적용됩니다."),
    indexNotice,
    h("div", { class: "jump search" }, select, reset, retry), status,
    h("table", { class: "list", "aria-label": "핵심어 용례" },
      h("thead", {}, h("tr", {}, ["작품·행 번호", "원문", "번역"].map(label => h("th", { scope: "col" }, label)))),
      body)];
}

function usagePanel(entry, works) {
  const select = h("select", { "aria-label": "용례 집계 기준" },
    ...[["work", "작품별"], ["author", "저자별"], ["period", "시대별"]].map(([value, label]) => h("option", { value }, label)));
  const list = h("ol");
  function draw() {
    const counts = usageCounts(entry, works, select.value);
    const total = counts.reduce((n, [, count]) => n + count, 0);
    list.replaceChildren(...counts.map(([key, count]) => h("li", {},
      select.value === "work" ? h("a", { href: "#/work/" + encodeURIComponent(key) },
        works.find(w => w.slug === key)?.title_ko ?? key) : key,
      " · " + count + "줄 (" + (100 * count / total).toFixed(1) + "%) ",
      h("progress", { max: counts[0][1], value: count, "aria-label": key + " 용례 수" }))));
  }
  select.onchange = draw;
  draw();
  return h("details", {}, h("summary", {}, "용례 통계"), select,
    h("p", { class: "notes" }, (entry.counts ? "색인 전체" : "제공된 " + entry.rows.length + "개 표본") +
      "에서 표제어가 나타난 줄 수와 비중입니다. 같은 줄의 반복은 한 번으로 셉니다. 시대는 저자 활동기 기준입니다."), list);
}

function translationPanel(entry, works, bySlug) {
  const input = h("input", { "aria-label": "비교할 번역어", placeholder: "예: 덕, 탁월성", maxlength: 200, required: true });
  const output = h("div", { role: "status" });
  const catalog = new Map(works.map(w => [w.slug,w]));
  return h("details", {}, h("summary", {}, "시대·저자별 번역어 비교"),
    h("p", {}, "제공된 용례 중 번역이 있는 줄에서 후보 문자열을 찾습니다. 한 줄이 여러 후보에 포함될 수 있습니다."),
    h("form", { onsubmit: e => {
      e.preventDefault();
      const words = [...new Set(input.value.split(",").map(x => x.trim()).filter(Boolean))];
      if (!words.length) return output.replaceChildren("번역어를 입력하세요.");
      const groups = new Map();
      for (const [slug, ref] of entry.rows) {
        const body = bySlug.get(slug)?.rows?.get(ref)?.rev?.body;
        if (!body) continue;
        const label = periodOf(slug) + " · " + (catalog.get(slug)?.author_ko || slug);
        if (!groups.has(label)) groups.set(label, words.map(() => []));
        words.forEach((word,i) => {
          if (body.includes(word)) groups.get(label)[i].push(h("li", {},
            h("a", { href: rowLink(slug,ref) }, (catalog.get(slug)?.title_ko || slug) + " " + ref), " ", body));
        });
      }
      output.replaceChildren(groups.size ? h("ul", {}, [...groups].map(([label, hits]) =>
        h("li", {}, label, hits.map((rows,i) => h("details", {},
          h("summary", {}, words[i] + " · " + rows.length + "줄"), h("ul", {}, rows)))))) : "비교할 번역이 없습니다.");
    } }, input, h("button", { type: "submit" }, "번역어 비교")), output);
}
