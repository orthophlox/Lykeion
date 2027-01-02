import { db } from "./data.js";
import { h, toast } from "./dom.js";
import { state, can, canReview } from "./state.js";

const button = (label, onclick, disabled = false) => h("button", {type:"button",onclick,disabled}, label);

function editor(body, options, save, cancel) {
  const question = h("textarea", {required:true,maxlength:300}, body.question);
  const rows = h("div");
  const add = button("단계 추가", () => insert("", ""));
  function update() {
    const list = [...rows.children];
    list.forEach((row,i) => {
      row.querySelector("legend").textContent = (i+1)+"단계";
      const [up,down,remove] = row.querySelectorAll("button");
      up.disabled = i === 0;
      down.disabled = i === list.length-1;
      remove.disabled = list.length <= 2;
    });
    add.disabled = list.length >= 12;
  }
  function insert(id, note) {
    const choice = h("select", {required:true,"aria-label":"읽을 항목"},
      h("option",{value:""},"선택하세요"),
      [...options].map(([key,name]) => h("option",{value:key,selected:key===id},name)));
    const row = h("fieldset",{},h("legend"),choice,
      h("textarea", {required:true,maxlength:600,"aria-label":"읽기 안내"},note),
      h("div",{class:"toolbar"},
        button("위로",()=>{ rows.insertBefore(row,row.previousElementSibling); update(); }),
        button("아래로",()=>{ rows.insertBefore(row.nextElementSibling,row); update(); }),
        button("삭제",()=>{ row.remove(); update(); })));
    rows.append(row);
    update();
  }
  body.steps.forEach(s=>insert(s.id,s.note));
  const form = h("form", {class:"guide-editor"},h("label",{},"함께 생각할 질문",question),rows,
    h("div",{class:"toolbar"},add,h("button",{type:"submit"},"검토 요청"),button("취소",cancel)));
  form.onsubmit = event => {
    event.preventDefault();
    const steps = [...rows.children].map(row=>({id:row.querySelector("select").value,note:row.querySelector("textarea").value.trim()}));
    if (!question.value.trim() || steps.some(s=>!s.note) || new Set(steps.map(s=>s.id)).size !== steps.length)
      return toast("빈칸이나 중복된 항목을 확인해 주세요.");
    save({question:question.value.trim(),steps});
  };
  return form;
}

export function panel(title, label, guides, options, render, cls="") {
  if (!guides.length) return null;
  const choice = h("select",{"aria-label":label},guides.map((g,i)=>h("option",{value:i},g.name)));
  const host = h("div");
  const root = h("details",{class:cls},h("summary",{},title),choice,host);
  let serial = 0;
  function display(body) {
    return h("div",{},h("p",{},body.question),h("ol",{},body.steps.map(({id,note})=>
      h("li",{},render(id) || "현재 미수록",h("p",{},note)))));
  }
  async function load() {
    const ticket = ++serial;
    const {key,body} = guides[choice.selectedIndex];
    const uid = state.user?.id;
    host.replaceChildren(display(body));
    if (!db || !root.open) return;
    const {data,error} = uid ? await db.rpc("guide_versions",{p_key:key})
      : await db.from("published_guides").select("id,body").eq("guide_key",key).maybeSingle();
    if (ticket !== serial || uid !== state.user?.id || !root.isConnected) return;
    if (error) return host.append(h("small",{},"새 판을 불러오지 못해 기본 안내를 표시합니다."),button("다시 시도",load));
    const published = uid ? data?.published : data;
    const current = published?.body ?? body;
    host.replaceChildren(display(current));
    if (!uid || !Array.isArray(data?.pending)) return;
    let editing = false;
    function close() {
      if (editing) state.dirty--;
      choice.disabled = editing = false;
      load();
    }
    async function send(action,params) {
      host.inert = choice.disabled = true;
      const {error} = await db.rpc(action,{p_key:key,...params});
      if (!root.isConnected || state.user?.id !== uid) return;
      host.inert = false;
      choice.disabled = editing;
      if (error) return toast(error.message.includes("stale_guide") ? "공개판이 바뀌었습니다. 내용을 복사하고 새 판에서 다시 제안해 주세요." : "저장하지 못했습니다. 권한과 연결을 확인해 주세요.");
      toast(editing ? "검토를 요청했습니다." : "검토 결과를 저장했습니다.");
      close();
    }
    for (const p of data.pending) {
      host.append(h("details",{},h("summary",{},(p.mine?"내 제안":"검토 대기")+" #"+p.id), display(p.body),
        !p.mine && canReview() && h("div",{class:"toolbar"},[true,false].map(approve=>
          button(approve?"승인":"반려",()=>send("review_guide",{p_id:p.id,p_approve:approve}))))));
    }
    if ((can("edit") || can("wiki_edit")) && !data.pending.some(p=>p.mine)) {
      host.append(button("수정 제안",()=>{
        state.dirty++;
        choice.disabled = editing = true;
        host.replaceChildren(editor(current,options,next=>send("propose_guide",{p_base:published?.id ?? 0,p_body:next}),close));
      }));
    }
  }
  choice.onchange = load;
  root.ontoggle = ()=>{ if (root.open && !choice.disabled) load(); };
  return root;
}
