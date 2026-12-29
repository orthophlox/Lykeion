// 로그인하면 읽던 자리와 책갈피를 계정에 보관한다. 로그인 전에는 이 브라우저에만 남긴다.
import { db, listMarks, listWorks, setMark } from "./data.js";
import { exportCollection, listCollections, moveBookmark, saveCollection } from "./bookmark-collections.js";
import { h, refLabel, rowLink } from "./dom.js";
import { explain } from "./messages.js";
import { state } from "./state.js";
import { loadMarkList } from "./marks-list.js";
import { readingReference } from "./reading-position.js";

const PLACE = "lyceum.place";
const RECENT_LIMIT = 5;
const currentReader = () => db ? state.user?.id ?? null : null;
const placeKey = (user) => user ? `${PLACE}.${user}` : PLACE;
const readTime = (place) => Date.parse(place?.at) || 0;

function recentPlaces(...groups) {
  const byWork = new Map();
  for (const place of groups.flat()) {
    if (typeof place?.slug !== "string" || typeof place.ref !== "string") continue;
    if (!byWork.has(place.slug) || readTime(place) >= readTime(byWork.get(place.slug))) byWork.set(place.slug, place);
  }
  return [...byWork.values()].sort((a, b) => readTime(b) - readTime(a)).slice(0, RECENT_LIMIT);
}

function localPlaces(user) {
  const key = placeKey(user);
  try {
    const places = JSON.parse(localStorage.getItem(`${key}.recent`));
    const legacy = JSON.parse(localStorage.getItem(key));
    return recentPlaces(Array.isArray(places) ? places : [], legacy).filter(place => !user || readTime(place));
  } catch {
    return [];
  }
}

function cachePlaces(user, places) {
  try {
    localStorage.setItem(`${placeKey(user)}.recent`, JSON.stringify(places));
    if (places.length) localStorage.setItem(placeKey(user), JSON.stringify(places[0]));
  } catch { /* 읽기는 계속한다. */ }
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
const syncTimers = new Map();
export function scheduleReadingPlace() {
  clearTimeout(timer);
  const user = currentReader();
  const route = location.hash;
  const observedAt = Date.now();
  timer = setTimeout(() => {
    if (currentReader() !== user || location.hash !== route) return;
    const list = document.querySelector(".rows[data-slug], .flow[data-slug]");
    if (!list) return;
    const ref = readingReference(list.querySelectorAll("article[data-ref], section[data-ref]"), window.innerHeight);
    const slug = list.dataset.slug;
    const previous = localPlaces(user);
    if (!ref || (previous[0]?.slug === slug && previous[0].ref === ref)) return;
    if (readTime(previous.find(place => place.slug === slug)) >= observedAt) return;
    const place = { slug, ref, at: new Date(observedAt).toISOString() };
    cachePlaces(user, recentPlaces(previous, place));
    if (user) {
      const key = `${user}/${slug}`;
      clearTimeout(syncTimers.get(key));
      syncTimers.set(key, setTimeout(() => {
        syncTimers.delete(key);
        void syncPlace(user, place);
      }, 1000));
    }
  }, 300);
}
window.addEventListener("scroll", scheduleReadingPlace, { passive: true });

// 더 최근에 읽은 자리로 이어 간다. 비로그인 기록을 로그인 계정으로 복사하지 않는다.
export async function readRecentPlaces() {
  const user = currentReader();
  if (!user) return localPlaces(null);
  try {
    const { data, error } = await db.from("reading_places")
      .select("read_at, passage:passages!inner(work_slug,ref)").eq("user_id", user)
      .order("read_at", { ascending: false }).limit(RECENT_LIMIT).abortSignal(AbortSignal.timeout(1800));
    if (currentReader() !== user) return [];
    const local = localPlaces(user);
    if (error) return local;
    const remote = data.flatMap(({ read_at, passage }) => passage
      ? [{ slug: passage.work_slug, ref: passage.ref, at: read_at }] : []);
    const merged = recentPlaces(local, remote);
    cachePlaces(user, merged);
    const remoteTimes = new Map(remote.map(place => [place.slug, readTime(place)]));
    for (const place of merged) {
      if (readTime(place) > (remoteTimes.get(place.slug) ?? 0)) void syncPlace(user, place);
    }
    return merged;
  } catch {
    return currentReader() === user ? localPlaces(user) : [];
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
  const user = currentReader();
  const [{ marks, catalogUnavailable, workName }, initialCollections] = await Promise.all([
    loadMarkList(listMarks, listWorks), listCollections(user).catch(() => null),
  ]);
  const collections = new Map((initialCollections ?? []).map(group => [group.id, group]));
  const work = h("select", { "aria-label": "책갈피 작품" });
  const groupFilter = h("select", { "aria-label": "책갈피 모음 필터" });
  const groupName = h("input", { maxlength: 80, required: true, "aria-label": "모음 이름", placeholder: "모음 이름" });
  const addGroup = h("button", { type: "submit" }, "모음 만들기");
  const renameGroup = h("button", { type: "button" }, "선택한 모음 이름 바꾸기");
  const deleteGroup = h("button", { type: "button" }, "선택한 모음 삭제");
  const download = h("button", { type: "button" }, "선택한 모음 CSV");
  const groupStatus = h("p", { class: "notes", role: "status" });
  const moves = new Map();
  const search = h("input", { type: "search", "aria-label": "책갈피 검색", placeholder: "제목·판본 번호·메모 검색" });
  const reset = h("button", { type: "button" }, "필터 초기화");
  const status = h("p", { class: "notes", role: "status" });
  const empty = h("p");
  const list = h("ul", { class: "recent" });
  const items = new Map();
  let changingGroup = false;

  function groupOptions() {
    return [...collections.values()].sort((a, b) => a.name.localeCompare(b.name, "ko"))
      .map(group => h("option", { value: group.id }, group.name));
  }

  function refreshGroups(selected = groupFilter.value) {
    groupFilter.replaceChildren(h("option", { value: "" }, "모든 모음"),
      h("option", { value: "unfiled" }, "모음 없음"), ...groupOptions());
    groupFilter.value = collections.has(selected) || selected === "unfiled" ? selected : "";
    for (const [mark, select] of moves) {
      select.replaceChildren(h("option", { value: "" }, "모음 없음"), ...groupOptions());
      select.value = collections.has(mark.collection) ? mark.collection : "";
      select.hidden = !collections.size;
    }
  }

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
      const group = m.collection || "unfiled";
      li.hidden = Boolean(work.value && m.slug !== work.value) || (groupFilter.value && group !== groupFilter.value)
        || !words.every((word) => haystack.includes(word));
      if (!li.hidden) count++;
    }
    status.textContent = `책갈피 ${items.size}개 중 ${count}개 표시`;
    reset.disabled = !search.value && !work.value && !groupFilter.value;
    renameGroup.disabled = deleteGroup.disabled = changingGroup || !collections.has(groupFilter.value);
    download.disabled = !collections.has(groupFilter.value)
      || ![...items.keys()].some(mark => mark.collection === groupFilter.value);
    empty.hidden = count > 0;
    empty.textContent = items.size ? "조건에 맞는 책갈피가 없습니다." : "아직 없습니다. 본문 줄의 ☆를 누르세요.";
  }

  for (const m of marks) {
    const memo = h("input", { maxlength: 500, placeholder: "메모", "aria-label": `${workName(m.slug)} ${refLabel(m.ref)} 메모` });
    memo.value = m.memo ?? "";
    const saved = h("small", { role: "status" });
    const save = h("button", { type: "submit" }, "메모 저장");
    const remove = h("button", { type: "button" }, "빼기");
    const move = h("select", { "aria-label": `${workName(m.slug)} ${refLabel(m.ref)} 책갈피 모음` });
    moves.set(m, move);
    const act = async (action) => {
      if (save.disabled) return;
      memo.disabled = save.disabled = remove.disabled = move.disabled = true;
      saved.textContent = "";
      try {
        await action();
      } catch (error) {
        alert(explain(error));
      } finally {
        memo.disabled = save.disabled = remove.disabled = move.disabled = false;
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
      } }, memo, save, remove, initialCollections && move, saved));
    move.addEventListener("change", () => {
      const value = move.value;
      act(async () => {
        try {
          await moveBookmark(user, m, value);
          m.collection = value;
          saved.textContent = "모음을 변경했습니다.";
          filter();
        } catch (error) {
          move.value = m.collection ?? "";
          throw error;
        }
      });
    });
    remove.addEventListener("click", () => act(async () => {
      await setMark(m, false, "");
      items.delete(m);
      moves.delete(m);
      li.remove();
      refreshWorks();
      filter();
    }));
    items.set(m, li);
    list.append(li);
  }
  refreshGroups();
  refreshWorks();
  filter();
  async function changeGroup(id, name) {
    if (changingGroup) return;
    changingGroup = addGroup.disabled = true;
    filter();
    try {
      const key = await saveCollection(user, id, name);
      if (name === null) {
        collections.delete(key);
        for (const mark of items.keys()) if (mark.collection === key) mark.collection = "";
      } else {
        collections.set(key, { id: key, name });
      }
      refreshGroups(id === null ? "" : key);
      groupName.value = "";
      groupStatus.textContent = name === null ? "모음을 삭제했습니다. 책갈피는 남아 있습니다." : "모음을 저장했습니다.";
    } catch (error) {
      groupStatus.textContent = explain(error, "모음을 저장하지 못했습니다");
    } finally {
      changingGroup = addGroup.disabled = false;
      filter();
    }
  }
  const collectionForm = h("form", { class: "inline", onsubmit: (event) => {
    event.preventDefault();
    if (groupName.value.trim()) void changeGroup(null, groupName.value.trim());
  } }, groupName, addGroup, renameGroup, deleteGroup, download);
  renameGroup.addEventListener("click", () => {
    if (groupName.reportValidity() && groupName.value.trim()) void changeGroup(groupFilter.value, groupName.value.trim());
  });
  deleteGroup.addEventListener("click", () => {
    if (confirm("이 모음을 삭제할까요? 책갈피는 남습니다.")) void changeGroup(groupFilter.value, null);
  });
  download.addEventListener("click", () => {
    const group = collections.get(groupFilter.value);
    if (group) exportCollection(group, [...items.keys()].filter(mark => mark.collection === group.id), workName);
  });
  groupFilter.addEventListener("change", filter);
  work.addEventListener("change", filter);
  search.addEventListener("input", filter);
  reset.addEventListener("click", () => {
    search.value = "";
    work.value = "";
    groupFilter.value = "";
    filter();
    search.focus();
  });
  return [
    h("h1", {}, "책갈피"),
    h("p", { class: "lead" }, db ? "책갈피와 메모는 본인만 볼 수 있습니다." : "읽기 전용 미리보기입니다. 책갈피는 이 브라우저에만 저장됩니다."),
    catalogUnavailable && h("p", { class: "notes" }, "작품 제목을 불러오지 못해 작품 식별자로 표시합니다. 제목을 보려면 페이지를 새로고침해 주세요."),
    initialCollections ? [collectionForm, groupStatus] : h("p", { class: "notes" }, "책갈피 모음을 불러오지 못했습니다."),
    h("div", { class: "jump search" }, work, initialCollections && groupFilter, search, reset),
    status, empty, list,
  ];
}
