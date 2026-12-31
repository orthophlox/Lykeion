import { db, listWorks } from "./data.js";
import { h, rowLink } from "./dom.js";
import { state } from "./state.js";
import { recentReading, readPlace } from "./marks.js";

export function syncPanel(owner, read, change) {
  if (!db || owner === "guest") return null;
  const status = h("p", { role: "status" });
  const key = "exarchivo.snapshot." + owner;
  const panel = h("fieldset", {}, h("legend", {}, "계정 동기화 · 수동"),
    "올리면 메모·단어장·인용문 전체가 계정에 비공개로 저장됩니다. 기기에서 지워도 계정에는 남습니다.",
    action("계정에 올리기", "push"), action("계정에서 합치기", "merge"), action("계정 사본 비우기", "clear"), status);
  function action(label, mode) {
    return h("button", { type: "button", onclick: async () => {
      panel.disabled = true;
      status.textContent = "계정 확인 중…";
      try {
        const { data, error } = await db.from("research_notes").select("version,entries").eq("member", owner).maybeSingle();
        if (error || state.user?.id !== owner) throw Error();
        const version = data?.version ?? 0;
        const remote = data?.entries ?? [];
        const local = read();
        if (mode === "merge") {
          const merged = new Map(local.map(n => [n.id,n]));
          for (const n of remote) {
            if (!["id","slug","ref","title","note","group","word","color"].every(k => typeof n[k] === "string")) throw Error();
            const old = merged.get(n.id);
            if (!old) merged.set(n.id,n);
            else if (Object.keys({...old,...n}).some(k => old[k] !== n[k])) {
              const id = n.id + ":remote:" + version;
              if (merged.has(id)) continue;
              const copy = { ...n, id, group: n.group + " (계정 사본)" };
              merged.set(copy.id,copy);
            }
          }
          if (!change(() => [...merged.values()])) throw Error();
          localStorage.setItem(key,String(version));
          status.textContent = "기기에 합쳤습니다. 같은 기록이 다르면 사본으로 보존합니다. 합친 내용을 계정에 올리려면 올리기를 누르세요.";
          return;
        }
        if (mode === "push" && remote.length && version !== Number(localStorage.getItem(key))) {
          status.textContent = "다른 기기의 기록이 있습니다. 계정에서 먼저 합쳐 주세요."; return;
        }
        const entries = mode === "clear" ? [] : local;
        if (!confirm("계정 기록 " + remote.length + "개를 " + entries.length + "개로 교체할까요?")) {
          status.textContent = "취소했습니다."; return;
        }
        const result = await db.rpc("sync_notes", { p_member: owner, p_version: version, p_entries: entries });
        if (result.error?.message.includes("version_conflict")) {
          status.textContent = "다른 기기에서 변경했습니다. 다시 합쳐 주세요."; return;
        }
        if (result.error || state.user?.id !== owner || !Number.isInteger(result.data)) throw Error();
        localStorage.setItem(key,String(result.data));
        status.textContent = "계정에 " + entries.length + "개를 저장했습니다.";
      } catch { status.textContent = "동기화 실패 · 계정, 저장 공간과 사본 크기(2MB)를 확인하세요."; }
      finally { panel.disabled = false; }
    } }, label);
  }
  return panel;
}

export function followWork(slug) {
  const owner = state.user?.id;
  if (!db || !owner) return null;
  const button = h("button", { type: "button" });
  const status = h("span", { role: "status" });
  let active;
  async function update() {
    button.disabled = true;
    try {
      if (owner !== state.user?.id) throw Error();
      if (active === undefined) {
        const { data, error } = await db.from("work_following").select("slug").eq("member",owner).eq("slug",slug);
        if (error) throw error;
        active = data.length > 0;
      } else {
        const { error } = await db.rpc("follow_work", { p_member: owner, p_slug: slug, p_on: !active });
        if (error) throw error;
        active = !active;
      }
      button.textContent = active ? "작품 구독 해제" : "작품 구독";
      status.textContent = active ? " 다른 사람의 새 번역 수정이 알림에 표시됩니다." : "";
    } catch {
      active = undefined;
      button.textContent = "구독 상태 다시 확인";
      status.textContent = " 구독 정보를 확인하지 못했습니다.";
    } finally { button.disabled = false; }
  }
  button.onclick = update;
  update();
  return h("div", {}, button, status);
}

export function dashboard() {
  const owner = state.user.id;
  const panel = h("section", {}, h("h2", {}, "나의 연구"));
  try {
    const notes = JSON.parse(localStorage.getItem("lykeion.notes.v1." + owner) || "[]");
    panel.append(h("details", {}, h("summary", {}, "이 기기의 연구 기록 · " + notes.length),
      h("ul", {}, notes.slice().reverse().map(n => h("li", {},
        h("a", { href: rowLink(n.slug,n.ref) }, n.title + " " + n.ref), " · " + n.group + " · " + n.note)))));
  } catch { panel.append("기기 기록을 읽지 못했습니다."); }
  Promise.allSettled([listWorks(),readPlace(),db.from("work_following").select("slug").eq("member",owner)])
    .then(([catalog,position,follows]) => {
      if (state.user?.id !== owner) return;
      const works = catalog.value || [];
      const place = position.value;
      const title = slug => works.find(w => w.slug === slug)?.title_ko || slug;
      const recent = recentReading(works);
      if (place) panel.append(h("p", {}, h("a", { href: rowLink(place.slug,place.ref) }, "이어서 읽기 · " + title(place.slug) + " " + place.ref)));
      if (recent) panel.append(recent);
      const rows = follows.value?.data;
      if (rows) panel.append(h("details", {}, h("summary", {}, "구독 작품 · " + rows.length),
        h("ul", {}, rows.map(({slug}) => h("li", {}, h("a", { href: "#/work/" + encodeURIComponent(slug) }, title(slug)))))));
    });
  return panel;
}
