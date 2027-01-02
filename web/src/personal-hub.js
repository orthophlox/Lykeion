import { db, listMarks } from "./data.js";
import { state, displayName } from "./state.js";
import { h } from "./dom.js";

function monthKey() {
  const d = new Date();
  return d.getFullYear() + "-" + String(d.getMonth()+1).padStart(2,"0") + "-01";
}

async function read(name, owner, params = {}) {
  const { data, error } = await db.rpc(name, { p_user: owner, ...params });
  if (error || !data || owner !== state.user?.id) throw Error();
  return data;
}

export function personalHome(works) {
  const owner = state.user.id;
  const summary = h("p", { class: "notes" }, "독서 기록을 불러오는 중…");
  const shelf = h("div", { class: "links" });
  read("reading_month", owner, {p_month: monthKey()}).then(({days, goal}) => {
    const count = new Set(days.map(r => r.day)).size;
    const titles = new Set(days.map(r => r.slug)).size;
    const now = new Date();
    const target = Math.min(goal, new Date(now.getFullYear(), now.getMonth()+1, 0).getDate());
    summary.textContent = "이번 달 기록 · " + count + "일 · " + titles + "작품" + (target ? " · 목표 " + target + "일" : "");
    if (target) summary.append(h("progress", {value: count, max: target, "aria-label":"이번 달 독서 목표 달성도"}));
  }).catch(() => { summary.textContent = "이번 달 독서 기록을 불러오지 못했습니다."; });
  read("sync_shelf", owner).then(data => {
    for (const status of ["reading","want"]) {
      for (const w of works.filter(w => data[w.slug]?.status === status).slice(0,3)) {
        shelf.append(h("a", {href:"#/work/" + encodeURIComponent(w.slug)},
          (status === "reading" ? "읽는 중 · " : "읽을 예정 · ") + w.title_ko));
      }
    }
  }).catch(() => {});
  return h("section", {class:"personal-home"}, h("h2", {}, displayName() + "님의 서재"),
    summary, shelf, h("p", {class:"links"}, h("a", {href:"#/marks"}, "독서 달력과 통계"),
      h("a", {href:"#/me"}, "마이페이지 · 개인 데이터 관리")));
}

export function dataManager() {
  const owner = state.user.id;
  const status = h("p", {role:"status"});
  const keys = [
    ["최근 검색", "lykeion.search.v1." + owner],
    ["최근 읽은 위치", "exarchivo.recent.v1." + owner]
  ];
  const clear = ([label,key]) => {
    const button = h("button", {type:"button", onclick: () => {
      if (state.user?.id !== owner || !confirm("이 탭에서 " + label + " 기록을 지울까요?")) return;
      try {
        sessionStorage.removeItem(key);
        status.textContent = label + " 기록을 지웠습니다.";
        button.disabled = true;
      } catch { status.textContent = "브라우저 저장소에 접근하지 못했습니다."; }
    }}, label + " 지우기");
    return button;
  };
  const download = h("button", {type:"button", onclick: async () => {
    download.disabled = true;
    status.textContent = "기록을 모으고 있습니다…";
    try {
      const month = monthKey();
      const [journal, shelf, marks] = await Promise.all([
        read("reading_month",owner,{p_month:month}), read("sync_shelf",owner), listMarks()
      ]);
      if (state.user?.id !== owner) return;
      const tab = Object.fromEntries(keys.map(([label,key]) => [label,JSON.parse(sessionStorage.getItem(key) || "[]")]));
      const notes = JSON.parse(localStorage.getItem("lykeion.notes.v1." + owner) || "[]");
      const positions = JSON.parse(localStorage.getItem("exarchivo.positions." + owner) || "[]");
      const json = JSON.stringify({positions,month,journal,shelf,marks,tab,notes},null,2);
      const href = URL.createObjectURL(new Blob([json], {type:"application/json"}));
      h("a", {href, download:"exarchivo-" + month.slice(0,7) + ".json"}).click();
      setTimeout(() => URL.revokeObjectURL(href), 30000);
      status.textContent = "다운로드를 요청했습니다. 파일을 안전하게 보관하세요.";
    } catch { status.textContent = "일부 기록을 읽지 못해 다운로드를 중단했습니다."; }
    finally { download.disabled = false; }
  }}, "내 독서 데이터 다운로드 (JSON)");
  return h("details", {}, h("summary", {}, "개인 데이터 관리"),
    h("p", {}, "계정의 책갈피·서재·이번 달 독서 기록과 진행률, 이 브라우저의 작품별 위치·메모·단어장, 이 탭의 최근 검색·읽은 위치가 파일에 포함됩니다."),
    download, h("p", {}, h("a", {href:"#/marks"}, "내 서재에서 책갈피와 날짜별 독서 기록 관리")),
    h("p", {}, "최근 검색과 최근 읽은 위치는 이 탭에서만 지웁니다. 계정의 이어 읽기 위치는 유지됩니다."),
    h("div", {class:"links"}, keys.map(clear)),
    h("button",{onclick:() => {
      if (owner !== state.user?.id || !confirm("이 브라우저의 작품별 위치를 모두 지울까요?")) return;
      try {
        localStorage.removeItem("exarchivo.positions." + owner);
        status.textContent = "작품별 위치를 지웠습니다.";
      } catch { status.textContent = "기록을 지우지 못했습니다."; }
    }},"이 브라우저의 작품별 위치 지우기"), status);
}
