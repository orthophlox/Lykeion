import { downloads } from "./offline.js";
import { syncPanel } from "./personal.js";
import { connections } from "./connections.js";
import { citationTool } from "./academic.js";
import { diffWords } from "./diff.js";
import { h, rowLink, toast } from "./dom.js";
import { allRows, listGlossary, wordForms } from "./data.js";
import { state } from "./state.js";
import { frequencies, quality, consistency, morphology, comparePassages, statusLabels } from "./research-utils.js";

const button = (text, onclick) => h("button", { type: "button", onclick }, text);

function comparison(slug, { matched, changes, currentOnly, fileOnly }) {
  const labels = { original: "원문", translation: "번역", translation_status: "검토 상태" };
  const diff = (before, after) => before.length + after.length > 12000
    ? [{ type: "del", text: before }, { type: "add", text: after }] : diffWords(before, after);
  const filters = [
    ["변경 전체", changes],
    ...Object.entries(labels).map(([key, label]) => [label + " 변경", changes.filter(c => c.fields.includes(key)), key]),
    ["현재에만 있음", currentOnly], ["파일에만 있음", fileOnly],
  ];
  const select = h("select", { "aria-label": "대조 결과 필터" },
    filters.map(([label, rows], i) => h("option", { value: i }, label + " · " + rows.length + "줄")));
  const list = h("ol", { class: "comparison" });
  const more = button("대조 결과 더 보기", append);
  let offset = 0;
  function render(entry, field) {
    const { current, previous, fields } = entry;
    const ref = current?.ref ?? entry.ref;
    const heading = filters[select.selectedIndex][1] === fileOnly ? ref : h("a", { href: rowLink(slug, ref) }, ref);
    if (!current) return h("li", {}, heading, h("p", {}, entry.original), h("p", {}, entry.translation));
    return h("li", {}, heading, fields.filter(key => !field || field === key).map(key => {
      if (key === "translation_status") return h("p", {}, "검토 상태 · ",
        statusLabels[previous[key]], " → ", statusLabels[current[key]]);
      const parts = diff(previous[key], current[key]);
      const side = (type, label, tag) => h("p", {}, h("strong", {}, label + " · "),
        parts.map(part => part.type === "same" ? part.text : part.type === type && h(tag, {}, part.text)));
      return h("div", { class: "compare-pair" }, side("del", "파일 " + labels[key], "del"),
        side("add", "현재 " + labels[key], "ins"));
    }));
  }
  function append() {
    const [, entries, field] = filters[select.selectedIndex];
    list.append(...entries.slice(offset, offset + 30).map(entry => render(entry, field)));
    offset += 30;
    more.hidden = offset >= entries.length;
  }
  select.addEventListener("change", () => { offset = 0; list.replaceChildren(); append(); });
  if (!changes.length && (fileOnly.length || currentOnly.length)) {
    select.selectedIndex = filters.findIndex(([, rows]) => rows === (fileOnly.length ? fileOnly : currentOnly));
  }
  append();
  return h("section", { "aria-label": "이전 판 대조" },
    h("p", {}, "일치하는 번호 " + matched + "줄 · 변경 " + changes.length + "줄 · 현재에만 " +
      currentOnly.length + "줄 · 파일에만 " + fileOnly.length + "줄"),
    !matched && h("p", { role: "alert" }, "공통 줄 번호가 없어 내용을 비교할 수 없습니다."),
    (currentOnly.length || fileOnly.length) > 0 && h("p", { class: "notes" },
      "구간 내보내기나 줄 분할·병합으로 번호가 다를 수 있습니다. 한쪽에만 있는 줄은 별도로 확인하세요."),
    changes.length > 0 && h("p", {}, "파일 → 현재 · ", h("del", {}, "삭제"), " / ", h("ins", {}, "추가")),
    select, list, more);
}

export function research(work, rows, list) {
  const { slug } = work;
  const output = h("div", { "aria-live": "polite" });
  const line = (ref, ...children) => h("li", {}, h("a", { href: rowLink(slug, ref) }, ref), " ", children);
  let ticket = 0;
  async function run(load) {
    const id = ++ticket;
    output.textContent = "자료를 확인하고 있습니다.";
    try {
      const results = await load();
      if (id !== ticket) return;
      const items = h("ol");
      let index = 0;
      const more = button("결과 더 보기", () => {
        items.append(...results.slice(index, index + 50).map(render => render()));
        index += 50;
        more.hidden = index >= results.length;
      });
      output.replaceChildren(h("p", {}, "결과 " + results.length + "건"), items, more);
      more.click();
    } catch {
      if (id === ticket) output.textContent = "자료를 읽지 못했습니다. 분석 자료 또는 같은 작품의 Ex ArchivO JSON인지 확인하세요.";
    }
  }
  const parse = h("input", { placeholder: "예: genitive 또는 속격", "aria-label": "형태 분석 조건", required: true });
  const search = h("form", { class: "jump", onsubmit: event => {
    event.preventDefault();
    const term = parse.value.trim();
    if (term) run(async () => morphology(await wordForms(slug), term).map(([word, info]) =>
      () => h("li", {}, h("a", { href: "#/search/" + encodeURIComponent(word) + "/" + encodeURIComponent(slug) }, word), " · ", info)));
  } }, parse, h("button", { type: "submit" }, "형태 검색"));
  const compare = h("input", { type: "file", accept: ".json", onchange: async event => {
    const file = event.target.files[0];
    if (!file) return;
    event.target.value = "";
    const id = ++ticket;
    if (file.size > 20000000) {
      output.textContent = "20MB 이하의 JSON 파일을 선택하세요.";
      return;
    }
    output.textContent = "이전 판을 대조하고 있습니다.";
    try {
      const other = JSON.parse(await file.text());
      if (id !== ticket) return;
      const full = await allRows(slug);
      if (id !== ticket) return;
      output.replaceChildren(comparison(slug, comparePassages(slug, full.rows, other)));
    } catch (error) {
      if (id !== ticket) return;
      output.textContent = error.message === "duplicate_ref" ? "중복된 줄 번호가 있어 비교할 수 없습니다." :
        error instanceof SyntaxError || error.message === "invalid_export" ? "같은 작품에서 내보낸 Ex ArchivO JSON을 선택하세요." :
        "현재 작품을 읽지 못했습니다. 연결을 확인하고 파일을 다시 선택하세요.";
    }
  } });
  const source = h("input", { "aria-label": "검사할 원어", required: true, maxlength: 80, placeholder: "예: λόγος" });
  const variants = h("input", { "aria-label": "번역어 후보", required: true, maxlength: 300, placeholder: "말, 이성, 로고스" });
  const inspect = h("details", {}, h("summary", {}, "번역 일관성 검사"),
    h("p", { class: "notes" }, "원어 한 단어와 쉼표로 구분한 번역어를 입력하세요. 같은 어형이 있는 줄에서 후보 표현의 포함 여부를 봅니다. 번역 대응은 문맥에서 확인하세요."),
    h("form", { onsubmit: e => {
      e.preventDefault();
      const word = source.value, choices = variants.value;
      run(async () => consistency((await allRows(slug)).rows, word, choices).map(([label, hits]) =>
        () => h("li", {}, h("details", {}, h("summary", {}, label + " · " + hits.length + "줄"),
          h("ol", {}, hits.map(r => line(r.ref, r.text, h("p", {}, r.rev?.body))))))));
    } }, source, variants, h("button", {}, "후보별 대조")));
  const mode = h("select", { "aria-label": "본문 표시 방식", onchange: e => {
    if (e.target.value === "source" && list.querySelector(".translation form")) {
      toast("편집을 마친 뒤 번역을 숨길 수 있습니다.");
      e.target.value = "both";
    }
    list.dataset.mode = e.target.value;
  } }, h("option", { value: "both" }, "원문과 번역 함께"), h("option", { value: "source" }, "원문만 읽기"),
  h("option", { value: "translation" }, "번역만 읽기"));
  const focus = button("집중 읽기", () => {
    const active = list.classList.toggle("focused");
    focus.textContent = active ? "편집 도구 표시" : "집중 읽기";
    focus.setAttribute("aria-pressed", String(active));
  });
  return h("details", { class: "no-print research" }, h("summary", {}, "읽기·연구 도구"), h("a", { href: "#/concepts" }, "철학 개념 사전"),
    " · ", h("a", { href: "#/parallel/" + encodeURIComponent(slug) + "/" +
      encodeURIComponent((list.querySelector(".target") ?? list.firstElementChild)?.dataset.ref ?? "") }, "원전 병렬 읽기"),
    h("p", {}, "낱말을 누르면 사전이 열립니다. 줄 번호로 공유하고, 수정할 때 Ctrl+Enter로 저장하세요."),
    h("div", { class: "inline" }, mode, focus,
      button("어형 빈도", () => run(() => frequencies(rows).map(([word, count]) =>
        () => h("li", {}, h("a", { href: "#/search/" + encodeURIComponent(word) + "/" + encodeURIComponent(slug) }, word), " · " + count + "회")))),
      button("번역 점검", () => run(async () => {
        const [full, terms] = await Promise.all([allRows(slug), listGlossary()]);
        return quality(full.rows, terms.filter(t => t.lang === work.lang)).map(({ row, warnings }) =>
          () => line(row.ref, warnings.join(" · "), h("p", {}, row.text), h("p", {}, row.rev?.body)));
      }))),
    h("p", { class: "notes" }, "번역 점검은 누락·중복·숫자·표기 후보를 찾습니다. 문맥을 직접 확인하세요. 형태 검색은 가능한 분석을 모두 포함합니다."),
    inspect, state.user ? search : h("p", {}, "형태 검색은 로그인 후 이용할 수 있습니다."), h("label", {}, "이전 판과 대조 · 같은 작품의 JSON 선택 (20MB 이하, 파일은 이 기기에서만 처리)", compare),
    output, downloads(slug), connections(work, list), notebook(work, list, rows), citationTool(work, list));
}

function notebook(work, list, rows) {
  const owner = state.user?.id ?? "guest";
  const key = "lykeion.notes.v1." + owner;
  const panel = h("div");
  const group = h("input", { placeholder: "모음 이름", maxlength: 50, "aria-label": "모음 이름" });
  const note = h("textarea", { placeholder: "연구 메모 또는 단어 뜻", maxlength: 2000, required: true, "aria-label": "연구 메모" });
  const word = h("input", { placeholder: "단어장에 넣을 말 (선택)", maxlength: 100, "aria-label": "단어" });
  const colors = ["노랑", "파랑", "초록"];
  const color = h("select", { "aria-label": "강조 색상" }, colors.map(c => h("option", {}, c)));
  const ref = h("select", { "aria-label": "기록할 줄" }, [...list.children].map(el => h("option", {}, el.dataset.ref)));
  const link = entry => h("a", { href: rowLink(entry.slug, entry.ref) }, entry.title + " " + entry.ref);
  function read() {
    if (owner !== (state.user?.id ?? "guest")) throw new Error();
    const entries = JSON.parse(localStorage.getItem(key) || "[]");
    if (!Array.isArray(entries)) throw new Error();
    return entries;
  }
  function change(fn) {
    try {
      const entries = fn(read());
      localStorage.setItem(key, JSON.stringify(entries));
      paint(entries);
      return true;
    } catch { toast("기기 저장소와 로그인 계정을 확인하세요."); return false; }
  }
  const filter = h("input", { type: "search", placeholder: "제목, 모음, 인용문, 메모", "aria-label": "연구 기록 검색" });
  filter.oninput = () => paint(read());
  function exportGroup(name, items) {
    const text = items.map(e => [e.title + " " + e.ref, e.quote, e.source, e.license,
      new URL(rowLink(e.slug, e.ref), location.href).href, e.word, e.note].filter(Boolean).join("\n")).join("\n\n");
    const href = URL.createObjectURL(new Blob([name + "\n\n" + text], { type: "text/plain;charset=utf-8" }));
    h("a", { href, download: "exarchivo-notes.txt" }).click();
    setTimeout(() => URL.revokeObjectURL(href), 1000);
  }
  function paint(entries) {
    const marks = new Map(entries.filter(e => e.slug === work.slug).map(e => [e.ref, e.color]));
    for (const el of list.children) el.dataset.mark = marks.get(el.dataset.ref) ?? "";
    const groups = new Map();
    const query = filter.value.trim().toLowerCase();
    for (const e of entries) {
      if (![e.title, e.group, e.quote, e.note, e.word].join(" ").toLowerCase().includes(query)) continue;
      if (!groups.has(e.group)) groups.set(e.group, []);
      groups.get(e.group).push(e);
    }
    panel.replaceChildren(...Array.from(groups, ([name, items]) => h("details", {},
      h("summary", {}, name + " · " + items.length),
      button("표시된 모음 내보내기", () => exportGroup(name, items)),
      items.map(e => h("div", {}, link(e), " ", e.quote && h("blockquote", {}, e.quote),
        e.word ? h("details", {}, h("summary", {}, e.word), e.note,
          button("다시 복습", () => schedule(e, 1)), button("기억함", () => schedule(e, Math.min(90, (e.days || 1) * 2))),
          new Date(e.due).toLocaleDateString("ko-KR")) : e.note,
        button("모음 이동", () => {
          const next = prompt("옮길 모음 이름", e.group)?.trim();
          if (next && next.length <= 50) change(all => all.map(x => x.id === e.id ? { ...x, group: next } : x));
        }),
        button("기록 삭제", () => change(all => all.filter(item => item.id !== e.id))))))));
  }
  function schedule(e, days) {
    change(all => all.map(item => item.id === e.id ? { ...item, days, due: Date.now() + days * 86400000 } : item));
  }
  try { paint(read()); } catch { return h("p", {}, "기기 저장소를 사용할 수 없습니다."); }
  const save = h("form", { onsubmit: event => {
    event.preventDefault();
    if (!note.value.trim()) return;
    if (change(all => [...all, { id: crypto.randomUUID(), title: work.title_ko, slug: work.slug,
      quote: rows.find(row => row.ref === ref.value)?.text, source: work.source_url, license: work.license,
      ref: ref.value, word: word.value.trim(), group: group.value.trim() || "내 기록", color: color.value,
      note: note.value.trim(), due: Date.now() }])) {
      word.value = note.value = "";
      toast("이 기기에 저장했습니다.");
    }
  } }, ref, color, group, word, note, h("button", { type: "submit" }, "강조·메모 저장"));
  list.addEventListener("notebook-entry", event => {
    const detail = event.detail;
    if (owner !== (state.user?.id ?? "guest")) return;
    if ((word.value || note.value) && !confirm("입력 중인 단어와 메모를 바꿀까요?")) return;
    ref.value = detail.ref;
    word.value = (detail.word || "").slice(0, 100);
    note.value = (detail.text || "").slice(0, 2000);
    for (let el = save.parentElement; el; el = el.parentElement) if (el.tagName === "DETAILS") el.open = true;
    save.scrollIntoView({ block: "center" });
    note.focus({ preventScroll: true });
  });
  const anki = button("Anki 단어장 내보내기", () => {
    const cell = s => s.replace(/[\r\n\t]+/g, " ").replace(/^\s*[=+@-]/, s => "'" + s);
    const lines = read().filter(e => e.word).map(e => [cell(e.word), cell(e.note)].join("\t"));
    if (!lines.length) return toast("저장한 단어가 없습니다.");
    const href = URL.createObjectURL(new Blob(["#separator:tab\n#html:false\n" + lines.join("\n")], { type: "text/plain" }));
    h("a", { href, download: "exarchivo-anki.txt" }).click();
    setTimeout(() => URL.revokeObjectURL(href), 1000);
  });
  return h("details", {}, h("summary", {}, "연구 노트·단어장"),
    h("p", {}, "기본적으로 이 브라우저에 저장됩니다. 공용 기기에서는 민감한 정보를 적지 마세요. 탈퇴 후에도 남습니다."),
    save, syncPanel(owner, read, change), filter, anki, button("복습할 단어", () => paint(read().filter(e => e.word && e.due <= Date.now()))),
    button("전체 기록", () => { filter.value = ""; paint(read()); }), button("기기 기록 지우기", () => {
      if (confirm("기기 노트와 단어장을 모두 지울까요? 이후 올리기를 하면 계정에서도 삭제됩니다.")) change(() => []);
    }), panel);
}
