import { h, rowLink, toast } from "./dom.js";
import { allRows, listGlossary, wordForms } from "./data.js";
import { state } from "./state.js";
import { frequencies, quality, morphology, parallel } from "./research-utils.js";

const button = (text, onclick) => h("button", { type: "button", onclick }, text);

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
  const compare = h("input", { type: "file", accept: ".json", onchange: event => {
    const file = event.target.files[0];
    if (!file) return;
    run(async () => {
      if (file.size > 20000000) throw new Error();
      const other = JSON.parse(await file.text());
      return parallel(slug, (await allRows(slug)).rows, other).map(({ row, previous }) =>
        () => line(row.ref, h("p", {}, "현재 · ", row.text, " / ", row.rev?.body ?? ""),
          h("p", {}, "파일 · ", previous.original, " / ", previous.translation)));
    });
  } });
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
    search, h("label", {}, "이전 판과 대조 · 같은 작품의 JSON에서 번호가 일치하고 내용이 다른 줄만 표시 (20MB 이하)", compare),
    output, notebook(work, list));
}

function notebook(work, list) {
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
  function paint(entries) {
    const marks = new Map(entries.filter(e => e.slug === work.slug).map(e => [e.ref, e.color]));
    for (const el of list.children) el.dataset.mark = marks.get(el.dataset.ref) ?? "";
    const groups = new Map();
    for (const e of entries) {
      if (!groups.has(e.group)) groups.set(e.group, []);
      groups.get(e.group).push(e);
    }
    panel.replaceChildren(...Array.from(groups, ([name, items]) => h("details", {},
      h("summary", {}, name + " · " + items.length), items.map(e => h("p", {}, link(e), " ",
        e.word ? h("details", {}, h("summary", {}, e.word), e.note,
          button("다시 복습", () => schedule(e, 1)), button("기억함", () => schedule(e, Math.min(90, (e.days || 1) * 2))),
          new Date(e.due).toLocaleDateString("ko-KR")) : e.note,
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
      ref: ref.value, word: word.value.trim(), group: group.value.trim() || "내 기록", color: color.value,
      note: note.value.trim(), due: Date.now() }])) {
      word.value = note.value = "";
      toast("이 기기에 저장했습니다.");
    }
  } }, ref, color, group, word, note, h("button", { type: "submit" }, "강조·메모 저장"));
  const anki = button("Anki 단어장 내보내기", () => {
    const cell = s => s.replace(/[\r\n\t]+/g, " ").replace(/^\s*[=+@-]/, s => "'" + s);
    const lines = read().filter(e => e.word).map(e => [cell(e.word), cell(e.note)].join("\t"));
    if (!lines.length) return toast("저장한 단어가 없습니다.");
    const href = URL.createObjectURL(new Blob(["#separator:tab\n#html:false\n" + lines.join("\n")], { type: "text/plain" }));
    h("a", { href, download: "exarchivo-anki.txt" }).click();
    setTimeout(() => URL.revokeObjectURL(href), 1000);
  });
  return h("details", {}, h("summary", {}, "연구 노트·단어장"),
    h("p", {}, "이 브라우저에만 저장됩니다. 공용 기기에서는 민감한 정보를 적지 마세요. 탈퇴 후에도 남습니다."),
    save, anki, button("복습할 단어", () => paint(read().filter(e => e.word && e.due <= Date.now()))),
    button("전체 기록", () => paint(read())), button("기기 기록 지우기", () => {
      if (confirm("현재 계정의 이 브라우저 연구 노트와 단어장을 모두 지울까요?")) change(() => []);
    }), panel);
}
