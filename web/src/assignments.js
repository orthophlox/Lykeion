import { assignRange, listAssignments, closeAssignment, listWorks } from "./data.js";
import { h, rowLink } from "./dom.js";
import { explain } from "./messages.js";

export function assignments(members) {
  const list = h("ul");
  const status = h("p", { role: "status" });
  const panel = h("details", {}, h("summary", {}, members ? "번역 작업 배정" : "배정된 작업"), status, list);
  let busy = false;
  async function load(action) {
    if (busy) return;
    busy = true;
    status.textContent = "처리 중…";
    try {
      if (action) await action();
      const tasks = await listAssignments();
      list.replaceChildren(...tasks.map(t => h("li", {},
        h("a", { href: rowLink(t.slug, t.start_ref) }, t.title + " " + t.start_ref + " ~ " + t.end_ref),
        " · ", t.member, t.outdated && " · 줄 변경 확인 필요 ",
        h("button", { onclick: () => {
          if (confirm("배정 목록에서 지울까요? 번역은 유지됩니다.")) load(() => closeAssignment(t.id));
        } }, "배정 종료"))));
      status.textContent = "진행 중 " + tasks.length + "건";
    } catch (e) { status.textContent = explain(e, "작업 배정을 확인하지 못했습니다"); }
    finally { busy = false; }
  }
  panel.addEventListener("toggle", async () => {
    if (!panel.open) return;
    await load();
    if (!members || panel.querySelector("form")) return;
    try {
      const works = await listWorks();
      const options = members.filter(m => !m.is_blocked && (m.role !== "pending" || m.is_admin));
      const select = (label, items) => h("select", { required: true, "aria-label": label }, items.map(([value, name]) => h("option", { value }, name)));
      const work = select("배정 작품", works.map(w => [w.slug, w.title_ko]));
      const member = select("담당자", options.map(m => [m.id, m.display_name + " · " + (m.email || m.id)]));
      const input = label => h("input", { required: true, placeholder: label, "aria-label": label });
      const start = input("시작 원번호"), end = input("끝 원번호");
      panel.append(h("p", {}, "원번호를 입력하세요. 예시 17a#1 ~ 17b#2. 배정은 편집 권한을 변경하지 않습니다."),
        h("form", { class: "jump", onsubmit: e => {
          e.preventDefault();
          load(() => assignRange({ p_work: work.value, p_user: member.value, p_start: start.value.trim(), p_end: end.value.trim() }));
        } }, work, start, end, member, h("button", { type: "submit" }, "배정")));
    } catch { status.textContent = "작품을 불러오지 못했습니다. 닫았다가 다시 여세요."; }
  });
  return panel;
}
