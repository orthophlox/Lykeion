// 읽던 자리(이 브라우저)와 책갈피(계정. DB가 없으면 이 브라우저). 둘 다 본인만 본다.
import { db, listMarks, listWorks, setMark } from "./data.js";
import { h, refLabel, rowLink } from "./dom.js";
import { explain } from "./messages.js";
import { state } from "./state.js";
import { loadMarkList } from "./marks-list.js";
import { readingReference } from "./reading-position.js";

const PLACE = "lyceum.place";

// 행·문단 화면을 내려 읽으면 현재 보이는 줄을 같은 저장 형식으로 기억한다.
let timer = 0;
window.addEventListener("scroll", () => {
  clearTimeout(timer);
  timer = setTimeout(() => {
    const list = document.querySelector(".rows[data-slug], .flow[data-slug]");
    if (!list || window.scrollY === 0) return;
    const ref = readingReference(list.querySelectorAll("article[data-ref], section[data-ref]"), window.innerHeight);
    if (ref) try { localStorage.setItem(PLACE, JSON.stringify({ slug: list.dataset.slug, ref })); } catch { /* 저장소가 막혀도 읽기는 계속한다. */ }
  }, 300);
}, { passive: true });

// 읽던 자리 {slug, ref}. 없으면 null.
export function readPlace() {
  try {
    const { slug, ref } = JSON.parse(localStorage.getItem(PLACE));
    return typeof slug === "string" && typeof ref === "string" ? { slug, ref } : null;
  } catch {
    return null; // 저장한 것이 없거나 깨진 값
  }
}

export const canMark = () => !db || Boolean(state.user);

// marks: 지금 책갈피 목록 (listMarks). 줄마다의 ☆ 단추.
export function starButton(slug, p, marks) {
  if (!canMark()) return null;
  let on = marks.some((m) => m.slug === slug && m.ref === p.ref);
  const button = h("button", { type: "button", class: "talk" });
  const paint = () => {
    button.textContent = on ? "★" : "☆";
    button.classList.toggle("has", on);
    button.setAttribute("aria-label", on ? "책갈피 빼기" : "책갈피 넣기");
    button.setAttribute("aria-pressed", String(on));
  };
  button.addEventListener("click", async () => {
    if (button.disabled) return;
    button.disabled = true;
    try {
      await setMark({ slug, ref: p.ref, id: p.id }, !on, "");
      on = !on;
      paint();
    } catch (error) {
      alert(explain(error, "책갈피를 저장하지 못했습니다"));
    } finally {
      button.disabled = false;
    }
  });
  paint();
  return button;
}

// 제목, 판본 번호, 저장된 메모를 검색한다. 공백으로 구분한 검색어가 모두 일치해야 한다.
const normalized = (value) => String(value ?? "").normalize("NFKC").toLocaleLowerCase();

export async function marksView() {
  if (!canMark()) return [h("h1", {}, "책갈피"), h("p", {}, "로그인하면 책갈피를 쓸 수 있습니다.")];
  const { marks, catalogUnavailable, workName } = await loadMarkList(listMarks, listWorks);
  const work = h("select", { "aria-label": "책갈피 작품" });
  const search = h("input", { type: "search", "aria-label": "책갈피 검색", placeholder: "제목·판본 번호·메모 검색" });
  const reset = h("button", { type: "button" }, "필터 초기화");
  const status = h("p", { class: "notes", role: "status" });
  const empty = h("p");
  const list = h("ul", { class: "recent" });
  const items = new Map();

  function refreshWorks() {
    const selected = work.value;
    const slugs = [...new Set([...items.keys()].map((m) => m.slug))];
    slugs.sort((a, b) => workName(a).localeCompare(workName(b), "ko"));
    work.replaceChildren(h("option", { value: "" }, "모든 작품"),
      ...slugs.map((slug) => h("option", { value: slug }, workName(slug))));
    work.value = slugs.includes(selected) ? selected : "";
  }

  function filter() {
    const words = normalized(search.value).trim().split(/\s+/).filter(Boolean);
    let count = 0;
    for (const [m, li] of items) {
      const haystack = normalized([workName(m.slug), m.slug, m.ref, refLabel(m.ref), m.memo].join(" "));
      li.hidden = Boolean(work.value && m.slug !== work.value) || !words.every((word) => haystack.includes(word));
      if (!li.hidden) count++;
    }
    status.textContent = `책갈피 ${items.size}개 중 ${count}개 표시`;
    reset.disabled = !search.value && !work.value;
    empty.hidden = count > 0;
    empty.textContent = items.size ? "조건에 맞는 책갈피가 없습니다." : "아직 없습니다. 본문 줄의 ☆를 누르세요.";
  }

  for (const m of marks) {
    const memo = h("input", { maxlength: 500, placeholder: "메모", "aria-label": `${workName(m.slug)} ${refLabel(m.ref)} 메모` });
    memo.value = m.memo ?? "";
    const saved = h("small", { role: "status" });
    const save = h("button", { type: "submit" }, "메모 저장");
    const remove = h("button", { type: "button" }, "빼기");
    const act = async (action) => {
      if (save.disabled) return;
      memo.disabled = save.disabled = remove.disabled = true;
      saved.textContent = "";
      try {
        await action();
      } catch (error) {
        alert(explain(error));
      } finally {
        memo.disabled = save.disabled = remove.disabled = false;
      }
    };
    const li = h("li", {},
      h("a", { href: rowLink(m.slug, m.ref) }, `${workName(m.slug)} ${refLabel(m.ref)}`),
      h("form", { class: "inline", onsubmit: (event) => {
        event.preventDefault();
        act(async () => {
          await setMark(m, true, memo.value);
          m.memo = memo.value;
          saved.textContent = "저장했습니다.";
          filter();
        });
      } }, memo, save, remove, saved));
    remove.addEventListener("click", () => act(async () => {
      await setMark(m, false, "");
      items.delete(m);
      li.remove();
      refreshWorks();
      filter();
    }));
    items.set(m, li);
    list.append(li);
  }
  refreshWorks();
  filter();
  work.addEventListener("change", filter);
  search.addEventListener("input", filter);
  reset.addEventListener("click", () => {
    search.value = "";
    work.value = "";
    filter();
    search.focus();
  });
  return [
    h("h1", {}, "책갈피"),
    h("p", { class: "lead" }, db ? "책갈피와 메모는 본인만 볼 수 있습니다." : "읽기 전용 미리보기입니다. 책갈피는 이 브라우저에만 저장됩니다."),
    catalogUnavailable && h("p", { class: "notes" }, "작품 제목을 불러오지 못해 작품 식별자로 표시합니다. 제목을 보려면 페이지를 새로고침해 주세요."),
    h("div", { class: "jump search" }, work, search, reset),
    status, empty, list,
  ];
}
