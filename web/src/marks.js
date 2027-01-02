import { activeReference } from "./reader-navigation.js";
import { bookshelf, noteList, wordReview } from "./bookshelf.js";
// 로그인하면 읽던 자리와 책갈피를 계정에 보관한다. 로그인 전에는 이 브라우저에만 남긴다.
import { db, listMarks, listWorks, setMark } from "./data.js";
import { h, refLabel, rowLink } from "./dom.js";
import { explain } from "./messages.js";
import { state } from "./state.js";
import { loadMarkList } from "./marks-list.js";
import { paragraphLink, readingReference } from "./reading-position.js";

const PLACE = "lyceum.place";
const currentReader = () => db ? state.user?.id ?? null : null;
const placeKey = (user) => user ? `${PLACE}.${user}` : PLACE;

// 탭 안에서만 작품별 위치를 보관한다. 서버의 마지막 읽기 위치와 별개다.
const recentKey = user => "exarchivo.recent.v1." + (user ?? "guest");
function recentPlaces(user) {
  try {
    const list = JSON.parse(sessionStorage.getItem(recentKey(user)));
    return Array.isArray(list) ? list.filter(p => typeof p?.slug === "string" &&
      typeof p.ref === "string" && p.ref.length).slice(0, 8) : [];
  } catch { return []; }
}

const positionKey = user => "exarchivo.positions." + (user ?? "guest");
function positions(user) {
  try {
    const list = JSON.parse(localStorage.getItem(positionKey(user)));
    return Array.isArray(list) ? list.filter(p => typeof p?.slug === "string" && typeof p.ref === "string") : [];
  } catch { return []; }
}
export function workPosition(slug) {
  return positions(currentReader()).find(p => p.slug === slug);
}
function rememberWork(user, slug, ref, flow) {
  try {
    const saved = positions(user);
    if (saved[0]?.slug !== slug || saved[0].ref !== ref || saved[0].flow !== flow)
      localStorage.setItem(positionKey(user), JSON.stringify([{slug,ref,flow,at:new Date().toISOString()},...saved.filter(p => p.slug !== slug)]));
  } catch { /* 탭 기록은 유지한다. */ }
  const recent = recentPlaces(user);
  if (recent[0]?.slug === slug && recent[0].ref === ref && recent[0].flow === flow) return;
  const updated = [{ slug, ref, flow }, ...recent.filter(p => p.slug !== slug)].slice(0, 8);
  try { sessionStorage.setItem(recentKey(user), JSON.stringify(updated)); } catch { /* 읽기 유지 */ }
}

export function recentReading(works) {
  const user = currentReader();
  const items = recentPlaces(user).flatMap(({ slug, ref, flow }) => {
    const work = works.find(w => w.slug === slug);
    if (!work) return [];
    const href = flow ? paragraphLink(slug, ref) : rowLink(slug, ref);
    return [h("li", {}, h("a", { href }, work.title_ko + " " + refLabel(ref)),
      " · " + (flow ? "문단 보기" : "행 보기"))];
  });
  if (!items.length) return null;
  const panel = h("details", {}, h("summary", {}, "이 탭에서 읽은 작품 · " + items.length + "편"),
    h("ol", {}, items), h("button", { type: "button", onclick: () => {
      try { sessionStorage.removeItem(recentKey(user)); panel.remove(); }
      catch { alert("탭 기록을 지우지 못했습니다."); }
    } }, "이 탭의 읽기 목록 지우기"));
  return panel;
}

function localPlace(user) {
  try {
    const place = JSON.parse(localStorage.getItem(placeKey(user)));
    if (typeof place?.slug !== "string" || typeof place.ref !== "string") return null;
    return !user || Number.isFinite(Date.parse(place.at)) ? place : null;
  } catch {
    return null;
  }
}

function cachePlace(user, place) {
  try { localStorage.setItem(placeKey(user), JSON.stringify(place)); } catch { /* 읽기는 계속한다. */ }
}

async function syncPlace(user, { slug, ref, at }) {
  if (currentReader() !== user) return;
  try {
    // 대기 중에 계정이 바뀌어도 서버는 p_user와 실제 로그인 사용자가 같은지 검사한다.
    await db.rpc("save_reading_place", { p_user: user, p_work: slug, p_ref: ref, p_read_at: at });
  } catch { /* 서버가 없거나 실패하면 이 계정의 브라우저 기록을 계속 쓴다. */ }
}

// 행·문단 화면을 내려 읽으면 현재 보이는 줄을 같은 저장 형식으로 기억한다.
let timer = 0;
let syncTimer = 0;
window.addEventListener("scroll", () => {
  clearTimeout(timer);
  const user = currentReader();
  const route = location.hash;
  const observedAt = Date.now();
  timer = setTimeout(() => {
    if (currentReader() !== user || location.hash !== route) return;
    const list = document.querySelector(".rows[data-slug], .flow[data-slug]");
    if (!list || window.scrollY === 0) return;
    const ref = activeReference(list) ?? readingReference(list.querySelectorAll("article[data-ref], section[data-ref]"), window.innerHeight);
    const slug = list.dataset.slug;
    const previous = localPlace(user);
    if (!ref) return;
    rememberWork(user, slug, ref, list.classList.contains("flow"));
    if (previous?.slug === slug && previous.ref === ref) return;
    if (user && Date.parse(previous?.at) >= observedAt) return;
    const place = { slug, ref };
    if (user) place.at = new Date(observedAt).toISOString();
    cachePlace(user, place);
    if (user) {
      clearTimeout(syncTimer);
      syncTimer = setTimeout(() => syncPlace(user, place), 1000);
    }
  }, 300);
}, { passive: true });

// 더 최근에 읽은 자리로 이어 간다. 비로그인 기록을 로그인 계정으로 복사하지 않는다.
export async function readPlace() {
  const user = currentReader();
  if (!user) return localPlace(null);
  try {
    const { data, error } = await db.from("reading_places")
      .select("read_at, passage:passages!inner(work_slug,ref)").eq("user_id", user)
      .abortSignal(AbortSignal.timeout(1800)).maybeSingle();
    if (currentReader() !== user) return null;
    const local = localPlace(user);
    if (error) return local;
    const remote = data?.passage && { slug: data.passage.work_slug, ref: data.passage.ref, at: data.read_at };
    if (remote && (!local || Date.parse(remote.at) >= Date.parse(local.at))) {
      cachePlace(user, remote);
      return remote;
    }
    if (local) void syncPlace(user, local);
    return local;
  } catch {
    return currentReader() === user ? localPlace(user) : null;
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

function recordSearch(user, workName, bookmarks) {
  const input = h("input", {type:"search", "aria-label":"개인 기록 통합 검색", placeholder:"작품·번호·메모·단어·모음"});
  const results = h("ul");
  const status = h("small");
  const kind = h("select", {"aria-label":"기록 종류"}, ["전체","책갈피","메모","단어장","강조"].map(label => h("option",{},label)));
  let limit = 30;
  const more = h("button",{hidden:true, onclick:() => {limit += 30; draw();}}, "기록 더 보기");
  function draw() {
    if (user !== currentReader()) return;
    const words = normalized(input.value).split(/\s+/).filter(Boolean);
    results.replaceChildren();
    more.hidden = true;
    status.textContent = "";
    if (!words.length && !kind.selectedIndex) return;
    let count = 0, failed = false;
    function add(r, labels) {
      if (!r?.slug || typeof r.ref !== "string" || (kind.selectedIndex && !labels.includes(kind.value))) return;
      const title = workName(r.slug);
      const detail = [r.word,r.group,r.note,r.memo,r.color].filter(Boolean).join(" · ");
      const text = normalized([title,r.slug,r.ref,refLabel(r.ref),detail,...labels].join(" "));
      if (!words.every(w => text.includes(w)) || ++count > limit) return;
      results.append(h("li",{},h("a",{href:rowLink(r.slug,r.ref)},title+" "+refLabel(r.ref)), " · ", labels.join("·"), h("p",{},detail)));
    }
    for (const m of bookmarks()) add(m,["책갈피"]);
    try {
      for (const n of JSON.parse(localStorage.getItem("lykeion.notes.v1." + (user ?? "guest")) || "[]"))
        add(n,[n.word && "단어장",n.note && "메모",n.color && "강조"].filter(Boolean));
    } catch { failed = true; }
    status.textContent = count+"건"+(failed ? " · 이 기기 기록을 읽지 못했습니다." : "");
    more.hidden = count <= limit;
  }
  input.oninput = kind.onchange = () => { limit = 30; draw(); };
  return {view:h("section",{},h("h2",{},"개인 기록 검색"),h("div",{class:"jump search"},input,kind),status,results,more),draw};
}

export async function marksView() {
  const user = currentReader();
  const enabled = canMark();
  let failed = false;
  const { marks, works, catalogUnavailable, workName } = await loadMarkList(async () => {
    if (!enabled) return [];
    try { return await listMarks(); }
    catch { failed = true; return []; }
  }, listWorks);
  if (user !== currentReader()) return [];
  const items = new Map();
  const records = recordSearch(user, workName, () => items.keys());
  const top = [h("h1", {}, "내 서재"), records.view,
    catalogUnavailable ? h("p", {}, "작품 제목을 불러오지 못해 독서 목록을 표시할 수 없습니다.") : bookshelf(works, recentPlaces(user)),
    wordReview(), noteList(), h("h2", {}, "책갈피")];
  if (!enabled) return [...top, h("p", {}, "로그인하면 책갈피를 쓸 수 있습니다.")];
  if (failed) return [...top, h("p", { role: "alert" }, "책갈피를 불러오지 못했습니다. 새로고침해 주세요.")];
  const work = h("select", { "aria-label": "책갈피 작품" });
  const search = h("input", { type: "search", "aria-label": "책갈피 검색", placeholder: "제목·판본 번호·메모 검색" });
  const reset = h("button", { type: "button" }, "필터 초기화");
  const status = h("p", { class: "notes", role: "status" });
  const empty = h("p");
  const list = h("ul", { class: "recent" });
  function refreshWorks() {
    const selected = work.value;
    const slugs = [...new Set([...items.keys()].map((m) => m.slug))];
    slugs.sort((a, b) => workName(a).localeCompare(workName(b), "ko"));
    work.replaceChildren(h("option", { value: "" }, "모든 작품"),
      ...slugs.map((slug) => h("option", { value: slug }, workName(slug))));
    work.value = slugs.includes(selected) ? selected : "";
  }

  function filter() {
    records.draw();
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
    ...top,
    h("p", { class: "lead" }, db ? "책갈피와 메모는 본인만 볼 수 있습니다." : "읽기 전용 미리보기입니다. 책갈피는 이 브라우저에만 저장됩니다."),
    h("div", { class: "jump search" }, work, search, reset),
    status, empty, list,
  ];
}
