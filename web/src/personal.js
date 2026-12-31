import { db, listWorks } from "./data.js";
import { h, rowLink } from "./dom.js";
import { state } from "./state.js";
import { recentReading, readPlace } from "./marks.js";

import { fingerprints, reconcile, restore, validate } from "./research-store.js";

export function syncPanel(owner, read, change, kind = "notes") {
  const notes = kind === "notes";
  const label = notes ? "연구 노트·단어장" : "구절 연결";
  const status = h("p", { role: "status" });
  const key = "exarchivo.base.v2." + kind + "." + owner;
  const panel = h("fieldset", {}, h("legend", {}, label + " 백업·복원"),
    h("p", {}, "백업 파일은 암호화되지 않습니다. 복원은 현재 기록에 추가하며 다른 내용은 사본으로 보존합니다."),
    h("button", { type: "button", onclick: () => {
      try {
        const entries = validate(read(),kind);
        const file = new Blob([JSON.stringify({ format: "exarchivo-research", version: 1, kind, entries })], {type:"application/json"});
        if (file.size > 10000000) throw Error();
        const href = URL.createObjectURL(file);
        h("a", { href, download: "exarchivo-" + kind + ".json" }).click();
        setTimeout(() => URL.revokeObjectURL(href), 30000);
      } catch { status.textContent = "백업 실패 · 기록 형식과 크기(10MB)를 확인하세요."; }
    } }, label + " JSON 백업"),
    h("label", {}, label + " JSON 복원", h("input", { type: "file", accept: ".json", onchange: async e => {
      const input = e.target, file = input.files[0];
      if (!file) return;
      try {
        if (file.size > 10000000) throw Error();
        const text = await file.text();
        const local = read(), next = restore(local,text,kind);
        const count = next.length - local.length;
        if (count && !confirm(label + " " + count + "개를 이 기기에 추가할까요?")) return;
        if (count && !change(() => next)) throw Error();
        status.textContent = "복원 완료 · " + count + "개 추가";
      } catch { status.textContent = "복원 실패 · 파일 형식, 크기(10MB), 저장 공간을 확인하세요."; }
      finally { input.value = ""; }
    } })), status);
  if (!db || owner === "guest") return panel;
  const table = notes ? "research_notes" : "research_connections";
  panel.append(h("p", {}, "수동 동기화 · 삭제도 반영됩니다. 다른 기기에서 수정한 기록은 보존합니다. 계정 사본을 비우면 다른 기기에서 합칠 때 삭제될 수 있습니다."),
    action("계정에 올리기", "push"), action("계정에서 합치기", "merge"), action("계정 사본 비우기", "clear"));
  function action(title, mode) {
    return h("button", { type: "button", onclick: async () => {
      panel.disabled = true;
      status.textContent = "계정 확인 중…";
      try {
        const before = localStorage.getItem(key);
        const base = JSON.parse(before || '{"version":0,"items":{}}');
        const { data, error } = await db.from(table).select("version,entries").eq("member",owner).maybeSingle();
        if (error || state.user?.id !== owner) throw Error();
        const version = data?.version ?? 0;
        const remote = validate(data?.entries ?? [],kind);
        const local = validate(read(),kind);
        const entries = mode === "clear" ? [] : local;
        const items = await fingerprints(mode === "merge" ? remote : entries);
        const merged = mode === "merge" && await reconcile(local,remote,base.items,version);
        if (before !== localStorage.getItem(key) || JSON.stringify(local) !== JSON.stringify(read())) {
          status.textContent = "다른 탭에서 변경했습니다. 다시 시도하세요."; return;
        }
        if (merged) {
          if (merged.removed && !confirm("계정에서 삭제된 기록 " + merged.removed + "개를 기기에서도 삭제할까요? 취소하면 합치지 않습니다.")) {
            status.textContent = "취소했습니다."; return;
          }
          if (!change(() => validate(merged.entries,kind))) throw Error();
          localStorage.setItem(key,JSON.stringify({ version,items }));
          status.textContent = "기기에 합쳤습니다. 충돌 " + merged.conflicts + "건 보존 · 계정에 반영하려면 올리기를 누르세요.";
          return;
        }
        if (mode === "push" && version !== base.version) {
          status.textContent = "다른 기기의 기록이 있습니다. 계정에서 먼저 합쳐 주세요."; return;
        }
        if (!confirm("계정 기록 " + remote.length + "개를 " + entries.length + "개로 교체할까요? 다른 기기에도 삭제가 반영될 수 있습니다.")) {
          status.textContent = "취소했습니다."; return;
        }
        const result = await db.rpc(notes ? "sync_notes" : "sync_connections",
          { p_member: owner, p_version: version, p_entries: entries });
        if (result.error?.message.includes("version_conflict")) {
          status.textContent = "다른 기기에서 변경했습니다. 다시 합쳐 주세요."; return;
        }
        if (result.error || state.user?.id !== owner || !Number.isInteger(result.data)) throw Error();
        if (before === localStorage.getItem(key)) localStorage.setItem(key,JSON.stringify({ version:result.data,items }));
        status.textContent = "계정에 " + entries.length + "개를 저장했습니다.";
      } catch { status.textContent = "동기화 실패 · 계정, 저장 공간과 사본 크기(2MB)를 확인하세요."; }
      finally { panel.disabled = false; }
    } }, title);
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
