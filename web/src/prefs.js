import { db } from "./data.js";
import { h, rowLink } from "./dom.js";
import { paragraphLink, readingReference } from "./reading-position.js";

// [저장하는 값, 화면에 보이는 이름]. 첫 항목이 아니라 DEFAULT가 기본값이다.
const CHOICES = {
  measure: { title: "본문 너비", default: "normal", options: [["narrow", "좁은 본문"], ["normal", "기본"], ["wide", "넓은 본문"]] },
  font: { title: "글꼴", default: "serif", options: [["serif", "세리프 (EB Garamond · KoPub 바탕)"], ["sans", "산세리프 (KoPub 돋움)"]] },
  size: { title: "글자 크기", default: "normal", options: [["small", "작게"], ["normal", "보통"], ["large", "크게"], ["xlarge", "아주 크게"]] },
  leading: { title: "줄 간격", default: "normal", options: [["tight", "좁게"], ["normal", "보통"], ["loose", "넓게"], ["wide", "아주 넓게"]] },
};

// 지금 보는 작품의 보기 방식 고르기. 작품 화면이 아니면 비워 둔다.
function viewChoice(dialog) {
  const [, mode, encoded, at] = location.hash.match(/^#\/(w|read)\/([^/]+)(?:\/at\/([^/]+))?/) ?? [];
  if (!encoded) return [];
  let slug, anchor;
  try { slug = decodeURIComponent(encoded); anchor = at ? decodeURIComponent(at) : null; }
  catch { return []; }
  const currentRef = () => {
    const root = document.querySelector(mode === "w" ? ".rows[data-slug]" : ".flow[data-slug]");
    if (root?.dataset.slug !== slug) return anchor;
    return readingReference(root.querySelectorAll(mode === "w" ? "article[data-ref]" : "section[data-ref]"),
      window.innerHeight, window.scrollY <= (document.querySelector("header")?.offsetHeight ?? 40));
  };
  const pick = (target, label) => h("button", {
    type: "button", "aria-pressed": String(mode === target),
    onclick: () => {
      const ref = currentRef();
      dialog.close();
      if (mode !== target) location.hash = target === "read" ? paragraphLink(slug, ref)
        : ref ? rowLink(slug, ref) : `#/w/${encodeURIComponent(slug)}`;
    },
  }, label);
  return [h("legend", {}, "보기 방식"), h("div", { class: "seg" }, pick("w", "줄(행) 단위"), pick("read", "문단 단위"))];
}

export function setupPrefs(button, theme) {
  const choices = { ...CHOICES, theme };
  const radios = new Map();
  const status = h("small", { "aria-live": "polite" });
  const retry = h("button", { type: "button", hidden: true }, "다시 동기화");
  const saveAll = h("button", { type: "button", hidden: true, onclick: () => {
    if (!account) return;
    for (const [name, inputs] of radios) account.pending[name] = inputs.find(input => input.checked).value;
    sync(account);
  } }, "현재 설정 전체를 계정에 저장");
  let account = null;
  const valid = (name, value) => choices[name].options.some(([v]) => value === v);
  function show(name, value) {
    if (!valid(name, value)) return;
    if (name === "theme") theme.apply(value);
    else document.documentElement.dataset[name] = value;
    for (const input of radios.get(name)) input.checked = input.value === value;
  }
  function local() {
    for (const [name, choice] of Object.entries(choices)) {
      let value;
      try { value = localStorage.getItem("lyceum." + name); } catch { /* 기본값 유지 */ }
      show(name, valid(name, value) ? value : choice.default);
    }
  }
  async function sync(current) {
    if (!current || current !== account || current.busy) return;
    current.busy = true;
    saveAll.disabled = true;
    retry.hidden = true;
    status.textContent = "동기화 중…";
    const patch = current.pending;
    current.pending = {};
    try {
      const { data, error } = await db.rpc("reader_settings", { p_user: current.id, p_patch: patch })
        .abortSignal(AbortSignal.timeout(10000));
      if (current !== account) return;
      if (error || !data) throw Error();
      for (const name of Object.keys(choices)) {
        if (!(name in current.pending)) show(name, data[name]);
      }
      saveAll.hidden = Object.keys(choices).every(name => valid(name, data[name]));
      status.textContent = Object.keys(data).length ? "계정과 동기화했습니다." : "설정을 바꾸면 계정에 저장됩니다.";
    } catch {
      if (current !== account) return;
      current.pending = { ...patch, ...current.pending };
      retry.hidden = false;
      status.textContent = "계정 동기화를 확인하지 못했습니다. ";
    } finally {
      current.busy = false;
      if (current === account) saveAll.disabled = false;
    }
    if (retry.hidden && Object.keys(current.pending).length) sync(current);
  }
  retry.onclick = () => sync(account);
  function change(name, value) {
    show(name, value);
    if (account) {
      account.pending[name] = value;
      sync(account);
    } else {
      try { localStorage.setItem("lyceum." + name, value); }
      catch { status.textContent = "이 화면에만 적용됩니다."; }
    }
  }
  const groups = Object.entries(choices).map(([name, choice]) => {
    const inputs = choice.options.map(([value]) => h("input", {
      type: "radio", name, value, onchange: () => change(name, value),
    }));
    radios.set(name, inputs);
    return h("fieldset", {}, h("legend", {}, choice.title),
      inputs.map((input, i) => h("label", {}, input, choice.options[i][1])));
  });
  const view = h("fieldset", {});
  const dialog = h("dialog", { id: "prefs", "aria-label": "읽기 설정" },
    h("form", { method: "dialog" }, view, groups, h("p", {}, status, retry, saveAll), h("button", { type: "submit" }, "닫기")));
  dialog.addEventListener("click", event => { if (event.target === dialog) dialog.close(); });
  document.body.append(dialog);
  local();
  status.textContent = "이 브라우저에 저장됩니다.";
  db?.auth.onAuthStateChange((event, session) => {
    const id = session?.user?.id;
    if (id === account?.id) return;
    local();
    retry.hidden = saveAll.hidden = true;
    account = id ? { id, pending: {}, busy: false } : null;
    status.textContent = id ? "계정 설정을 불러오는 중…" : "이 브라우저에 저장됩니다.";
    const current = account;
    if (current) setTimeout(() => sync(current), 0);
  });
  button.addEventListener("click", () => {
    const modes = viewChoice(dialog);
    view.replaceChildren(...modes);
    view.hidden = modes.length === 0;
    dialog.showModal();
    sync(account);
  });
}
