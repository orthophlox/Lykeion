import { allRows } from "./data.js";
import { h, rowLink, refLabel } from "./dom.js";
import { fold } from "./original-index.js";
import { highlightPassage, marked } from "./find-tools.js";
import { paragraphLink } from "./reading-position.js";
import { state } from "./state.js";

let previous;
export function workFinder(root, rows, flow) {
  const slug = root.dataset.slug;
  const owner = state.user?.id;
  const link = flow ? paragraphLink : rowLink;
  const saved = previous?.slug === slug && previous.owner === owner ? previous : null;
  const input = h("input", {type:"search", maxlength:100, "aria-label":"작품 안에서 검색", placeholder:"원문 또는 번역"});
  const list = h("ol");
  const count = h("p", {role:"status"});
  const button = (label, onclick) => h("button", {type:"button",onclick},label);
  let hits = [], query = "", offset = 0;
  const more = button("결과 더 보기", append);
  function jump(index) {
    if (!hits.length) return;
    const hit = hits[(index + hits.length) % hits.length];
    const href = link(slug,hit.ref);
    previous = {slug,owner,query,href};
    dialog.close();
    if (location.hash === href) decorate();
    else location.hash = href;
  }
  function append() {
    for (const hit of hits.slice(offset,offset+20)) {
      const index = offset++;
      const text = hit.original ? hit.text : hit.rev.body;
      list.append(h("li", {}, button(refLabel(hit.ref) + " · " + (hit.original ? "원문" : "번역"), () => jump(index)),
        h("p", {}, marked(text,query))));
    }
    more.hidden = offset >= hits.length;
  }
  let complete = flow || rows.some(row => "rev" in row);
  let ticket = 0;
  async function search() {
    const current = ++ticket;
    let partial = false;
    if (!complete && input.value.trim()) {
      before.disabled = after.disabled = more.hidden = true;
      count.textContent = "번역을 불러오는 중…";
      try {
        const data = await allRows(slug);
        if (current !== ticket || !root.isConnected) return;
        rows = data.rows;
        complete = true;
      } catch {
        if (current !== ticket) return;
        partial = true;
      }
    }
    query = input.value.trim();
    const key = fold(query);
    hits = [];
    if (query) for (const row of rows) {
      const original = key && fold(row.text).includes(key);
      if (original || row.rev?.body?.toLowerCase().includes(query.toLowerCase()))
        hits.push({ref:row.ref,text:row.text,rev:row.rev,original});
    }
    offset = 0;
    list.replaceChildren();
    const index = hits.findIndex(r => link(slug,r.ref) === location.hash);
    count.textContent = query ? (index < 0 ? "" : (index+1) + " / ") + hits.length + "문장" : "이 작품 전체에서 찾습니다.";
    before.disabled = after.disabled = !hits.length;
    if (partial) count.textContent += " · 번역을 불러오지 못해 원문만 검색했습니다.";
    append();
  }
  function move(step) {
    const i = hits.findIndex(r => link(slug,r.ref) === location.hash);
    jump(i < 0 ? (step > 0 ? 0 : -1) : i+step);
  }
  const before = button("이전 일치 문장", () => move(-1));
  const after = button("다음 일치 문장", () => move(1));
  const dialog = h("dialog", {class:"reader-dict", "aria-label":"작품 내 검색"},
    h("form", {onsubmit:e => {e.preventDefault(); search();}}, input, h("button", {type:"submit"}, "찾기"),
      button("닫기", () => dialog.close())), count, before, after, list, more);
  input.oninput = () => { ticket++; before.disabled = after.disabled = true; list.replaceChildren(); more.hidden = true; count.textContent = "Enter 또는 찾기를 누르세요."; };
  input.value = saved?.query || "";
  const open = button("작품 검색", () => { dialog.showModal(); input.select(); search(); });
  function decorate() {
    const target = root.querySelector(".target");
    if (!target || previous?.href !== location.hash || !root.isConnected) return;
    const mode = root.dataset.mode;
    if (mode !== "both") {
      const choice = document.querySelector(".reader-step select");
      if (choice) { choice.value = "both"; root.dataset.mode = "both"; }
    }
    for (const el of target.querySelectorAll(flow ? "p" : ".original,.translation .body")) {
      if (!el.querySelector("mark")) highlightPassage(el, previous.query, el.matches(".original"));
    }
    target.scrollIntoView({block:"center"});
  }
  if (saved?.href === location.hash) requestAnimationFrame(decorate);
  return [open,dialog];
}
