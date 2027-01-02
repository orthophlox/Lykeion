import { db } from "./data.js";
import { state } from "./state.js";
import { h, refLabel, rowLink } from "./dom.js";

const pad = n => String(n).padStart(2, "0");
const dayKey = d => [d.getFullYear(), pad(d.getMonth() + 1), pad(d.getDate())].join("-");
const percent = r => Math.floor(100 * r.reached / r.total);
const button = (title, onclick) => h("button", { type: "button", onclick }, title);

export function checkpoint(slug, current) {
  const out = h("div", { "aria-live": "polite" });
  const dialog = h("dialog", { class: "reader-dict", "aria-label": "독서 기록" }, out, button("닫기", () => dialog.close()));
  const open = button("기록", () => {
    const ref = current();
    const user = state.user?.id;
    dialog.showModal();
    if (!user || !db) {
      out.replaceChildren(h("p", {}, "로그인하면 진행률과 독서 달력을 내 서재에서 확인할 수 있습니다."),
        db ? button("로그인하기", () => { dialog.close(); document.querySelector("#auth button")?.click(); }) : "");
      return;
    }
    if (!ref) { out.textContent = "기록할 줄을 찾지 못했습니다."; return; }
    const save = button("여기까지 읽음", async () => {
      save.disabled = true;
      try {
        const { data, error } = await db.rpc("log_reading", { p_user: user, p_slug: slug, p_day: dayKey(new Date()), p_ref: ref });
        if (error || !data || state.user?.id !== user) throw Error();
        if (save.isConnected) out.replaceChildren(h("p", {}, "오늘 기록한 가장 먼 지점 · " + refLabel(data.ref) + " · " + percent(data) + "%"),
          h("a", { href: "#/marks" }, "내 서재에서 확인"));
      } catch { save.disabled = false; info.textContent = "저장하지 못했습니다. 다시 시도하세요."; }
    });
    const info = h("p", {}, "오늘의 독서 달력과 작품별 진행률에 이 위치를 기록합니다.");
    out.replaceChildren(h("h2", {}, "독서 기록 · " + refLabel(ref)), info, save);
  });
  return [open, dialog];
}

export function journal(works) {
  const user = state.user?.id;
  if (!db || !user) return h("p", { class: "notes" }, "로그인하면 독서 달력과 작품별 진행률을 기록할 수 있습니다.");
  const titles = new Map(works.map(w => [w.slug, w.title_ko]));
  const now = new Date();
  let month = new Date(now.getFullYear(), now.getMonth(), 1), ticket = 0;
  const body = h("div");
  const box = h("details", { class: "journal" }, h("summary", {}, "독서 달력과 작품별 진행률"),
    h("p", { class: "notes" }, "본문의 ‘기록’에서 직접 표시한 위치입니다. 진행률은 전체 줄 중 가장 멀리 표시한 줄의 비율입니다."), body);
  const entry = r => h("div", {}, h("a", { href: rowLink(r.slug, r.ref) }, (titles.get(r.slug) || r.slug) + " · " + refLabel(r.ref)),
    " · " + percent(r) + "% (" + r.reached + "/" + r.total + "줄)");
  async function load(delta = 0) {
    const mine = ++ticket;
    month = new Date(month.getFullYear(), month.getMonth() + delta, 1);
    const key = dayKey(month);
    body.textContent = "독서 기록을 불러오는 중…";
    try {
      const {data, error} = await db.rpc("reading_month", { p_user: user, p_month: key });
      if (user !== state.user?.id || mine !== ticket) return;
      if (error || !data) throw Error();
      const grid = h("div", { class: "journal-grid" }, [..."일월화수목금토"].map(d => h("small", {}, d)));
      for (let i = 0; i < month.getDay(); i++) grid.append(h("span"));
      const selected = h("div", { "aria-live": "polite" });
      const last = new Date(month.getFullYear(), month.getMonth()+1, 0).getDate();
      const days = new Set(data.days.map(r => r.day));
      const titles = new Set(data.days.map(r => r.slug)).size;
      let longest = 0, streak = 0;
      for (let i = 1; i <= last; i++) {
        streak = days.has(key.slice(0,8) + pad(i)) ? streak + 1 : 0;
        longest = Math.max(longest, streak);
      }
      const stats = h("p", {class:"notes"}, "이달 기록 · " + titles + "작품 · 최장 연속 " + longest + "일 · 기록일 비율 " + Math.round(days.size / last * 100) + "%");
      const goal = h("select", { "aria-label": "매월 독서 일수 목표" },
        h("option", { value: 0 }, "목표 없음"),
        Array.from({ length: 31 }, (_, i) => h("option", { value: i + 1 }, (i + 1) + "일")));
      goal.value = String(data.goal || 0);
      const goalText = data.goal ? " · " + days.size + " / " + Math.min(last, data.goal) + "일 달성" : "";
      async function change(name, args) {
        if (state.user?.id !== user || mine !== ticket) return;
        body.inert = true;
        try {
          const { error } = await db.rpc(name, { p_user: user, ...args }).abortSignal(AbortSignal.timeout(12000));
          if (error) throw error;
          await load();
        } catch {
          goal.value = String(data.goal || 0);
          body.append(h("p", { role: "alert" }, "변경을 확인하지 못했습니다. 달력을 다시 열어 확인하세요."));
        } finally { body.inert = false; }
      }
      goal.onchange = () => change("reading_goal", { p_days: Number(goal.value) });
      for (let n = 1; n <= last; n++) {
        const date = key.slice(0,8) + pad(n);
        if (!days.has(date)) { grid.append(h("span", {}, n)); continue; }
        const day = button(n, () => {
          grid.querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", String(b === day)));
          selected.replaceChildren(h("strong", {}, date), ...data.days.filter(r => r.day === date).map(entry),
            button("이 날짜 기록 삭제", () => {
              if (confirm(date + "의 독서 기록을 모두 삭제할까요? 작품별 진행률도 다시 계산됩니다."))
                change("remove_reading_day", { p_day: date });
            }));
        });
        day.setAttribute("aria-label", date + " 독서 기록");
        grid.append(day);
        if (date === data.days[0].day) day.click();
      }
      const next = button("다음 달", () => load(1));
      next.disabled = key.slice(0,7) >= dayKey(new Date()).slice(0,7);
      body.replaceChildren(h("label", {}, "매월 목표 ", goal, goalText), h("div", { class: "shelf-control" }, button("이전 달", () => load(-1)),
        h("strong", {}, key.slice(0,7) + " · " + days.size + "일 독서"), next), stats, grid,
        days.size ? selected : "이번 달에 표시한 기록이 없습니다.",
        h("h3", {}, "작품별 진행률"), ...data.progress.map(entry));
    } catch {
      if (mine === ticket) body.replaceChildren("기록을 불러오지 못했습니다. ", button("다시 시도", () => load()));
    }
  }
  box.ontoggle = () => { if (box.open) load(); };
  return box;
}
