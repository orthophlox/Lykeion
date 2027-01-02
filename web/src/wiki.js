import { notes as commentary } from "./guide-notes.js";
import { graph, compareSources, checkText } from "./wiki-research.js";
import { h, toast } from "./dom.js";
import { state, can, canReview, when } from "./state.js";
import { diffWords } from "./diff.js";
import { explain } from "./messages.js";
import { fold } from "./original-index.js";
import { address, terms, renderBody, currentSlug, sections, replaceSection, contributors, threads } from "./wiki-format.js";
import { dictionary, wikiRows, wikiCall, wikiVersion, recentVersions } from "./wiki-data.js";

let editing, saved;
const button = (text, onclick) => h("button", { type: "button", onclick }, text);
const status = page => page.protected ? "보호됨" : page.latest === page.approved ? "검토 완료"
  : page.approved ? "새 판 검토 대기" : "미검토 초안";

function editor(host, pages, page, initial = page, section = null) {
  if (host.childElementCount) return host.scrollIntoView();
  const owner = state.user?.id ?? null;
  const writable = owner && can("wiki_edit");
  const storage = () => owner ? localStorage : sessionStorage;
  const base = page?.latest ?? 0;
  const key = "wiki.draft." + (owner ?? "guest") + "." + (page?.slug ?? "_new") + (section ? "." + section.start : "");
  const slug = h("input", { required: true, maxlength: 80, pattern: "[a-z0-9][a-z0-9\\-]{0,79}", readOnly: !!page });
  const name = h("input", { required: true, maxlength: 100 });
  const words = h("input", { maxlength: 500 });
  const body = h("textarea", { required: true, rows: 12, maxlength: 30000, "aria-label": "본문" });
  if (section) {
    name.readOnly = words.readOnly = true;
    body.maxLength = 30000 - initial.body.length + section.value.length;
  }
  const complete = () => replaceSection(initial?.body ?? "", section, body.value);
  const summary = h("input", { maxlength: 300 });
  const preview = h("div");
  const message = h("p", { role: "status" });
  const submit = h("button", { type: "submit" }, "새 판 저장");
  const fields = { slug, name, terms: words, body, summary };
  const snapshot = () => Object.fromEntries(Object.entries(fields).map(([field, el]) => [field, el.value]));
  function populate(values) {
    for (const [field, el] of Object.entries(fields)) el.value = values?.[field] ?? "";
    preview.replaceChildren(renderBody(complete(), pages));
  }
  populate({ ...initial, body: section?.value ?? initial?.body, summary: section ? "문단 편집" : initial && initial.version !== base ? initial.version + "판으로 복원" : "" });
  body.defaultValue = body.value;
  let draft, opened, owned = null;
  try {
    opened = storage().getItem(key);
    draft = JSON.parse(opened);
  } catch { /* 저장소가 차단돼도 서버 편집은 허용한다. */ }
  const changed = "다른 임시 글을 보호하기 위해 자동 저장을 멈췄습니다. 필요한 내용을 복사한 뒤 다시 열어 주세요.";
  const initialValues = JSON.stringify(snapshot());
  const restore = draft && button("임시 글 불러오기", () => {
    if (draft.base !== base) {
      message.textContent = "이후 새 판이 등록됐습니다. 임시 글을 비교해 필요한 내용을 복사하세요.";
      preview.replaceChildren(h("pre", {}, draft.body));
      return;
    }
    if (JSON.stringify(snapshot()) !== initialValues) {
      if (!confirm("현재 입력한 내용을 임시 글로 바꿀까요?")) return;
    }
    populate(draft);
    owned = opened;
    message.textContent = "";
    restore.remove();
  });
  const guestKey = "wiki.draft.guest." + (page?.slug ?? "_new");
  let guestDraft, imported;
  if (owner && !section) {
    try { guestDraft = sessionStorage.getItem(guestKey); } catch { /* 저장소 사용 불가 */ }
  }
  const loadGuest = guestDraft && button("로그인 전 임시 글 불러오기", () => {
    try {
      const saved = JSON.parse(guestDraft);
      if (saved.base !== base || opened || owned) {
        preview.replaceChildren(h("pre", {}, saved.body));
        message.textContent = "새 판이나 기존 임시 글을 보호하기 위해 미리보기에만 표시합니다. 필요한 내용을 복사하세요.";
        return;
      }
      populate(saved);
      imported = guestDraft;
      keep();
      loadGuest.remove();
    } catch { message.textContent = "임시 글을 불러올 수 없습니다."; }
  });
  function keep() {
    if (owner !== (state.user?.id ?? null)) return;
    try {
      if (storage().getItem(key) !== owned) {
        message.textContent = changed;
        return;
      }
      const next = JSON.stringify({ base, ...snapshot() });
      storage().setItem(key, next);
      owned = next;
    }
    catch { message.textContent = "이 기기에는 임시 저장할 수 없습니다."; }
  }
  function close() {
    state.dirty = Math.max(0, state.dirty - 1);
    host.replaceChildren();
  }
  const erase = button("임시 글 삭제", () => {
    try {
      if (storage().getItem(key) !== (owned ?? opened)) {
        message.textContent = changed;
        return;
      }
      storage().removeItem(key);
      opened = owned = null;
      restore?.remove();
      message.textContent = "";
      toast("기기의 임시 글을 삭제했습니다.");
    }
    catch { toast("임시 글을 삭제하지 못했습니다."); }
  });
  const importAI = !section && page?.approved && h("details", {}, h("summary", {}, "AI 제안 문단 가져오기"),
    h("p", {}, "Wiki paragraph draft에서 받은 wiki-draft.json을 선택하세요. 추가한 문단은 출처 대조 후 저장하세요."),
    h("input", { type: "file", accept: ".json", "aria-label": "AI 제안 파일", onchange: async event => {
      const file = event.target.files[0];
      if (!file) return;
      try {
        if (file.size > 50000) throw new Error();
        const data = JSON.parse(await file.text());
        if (data.slug !== page.slug || data.version !== page.approved || typeof data.paragraph !== "string" ||
            data.paragraph.length > 3000 || !data.paragraph.trim() || /[\r\n]|\[\[/.test(data.paragraph) ||
            typeof data.model !== "string" || !/^[a-z0-9.-]{1,80}$/i.test(data.model)) throw new Error();
        if (submit.disabled || !form.isConnected || owner !== (state.user?.id ?? null)) return;
        const next = body.value + "\n\n**AI 제안 · " + data.model + "** " + data.paragraph;
        if (next.length > body.maxLength) throw new Error();
        body.value = next;
        body.dispatchEvent(new Event("input", { bubbles: true }));
        message.textContent = "AI 문단을 편집기에 추가했습니다. 검토 후 저장하세요.";
      } catch { message.textContent = "현재 승인판에 맞는 제안 파일인지 확인하세요."; }
    } }));
  const form = h("form", { class: "wiki-form", oninput: () => {
    keep();
    preview.replaceChildren(renderBody(complete(), pages));
  }, onsubmit: async event => {
    event.preventDefault();
    if (!writable || !can("wiki_edit") || submit.disabled || owner !== (state.user?.id ?? null)) return;
    const values = snapshot();
    if (!values.name.trim() || !values.body.trim()) {
      message.textContent = "개념 이름과 본문을 입력하세요.";
      return;
    }
    keep();
    for (const el of form.elements) el.disabled = true;
    try {
      await wikiCall("save", { p_slug: page?.slug ?? values.slug, p_base: base, p_name: section ? initial.name : values.name,
        p_terms: section ? initial.terms : values.terms, p_body: complete(), p_summary: values.summary });
    } catch (e) {
      for (const el of form.elements) el.disabled = false;
      message.textContent = explain(e, "저장 실패");
      return;
    }
    try {
      if (imported && sessionStorage.getItem(guestKey) === imported) sessionStorage.removeItem(guestKey);
      if (owned !== null && storage().getItem(key) === owned) storage().removeItem(key);
    } catch { /* 저장소 사용 불가 */ }
    if (!form.isConnected) return;
    close();
    if (state.dirty) {
      host.append(h("p", { role: "status" }, "문서를 저장했습니다. 토론 작성을 마치고 새 판을 확인하세요. ",
        button("저장한 판 불러오기", () => state.dirty ? toast("작성 중인 글이 있습니다.") : state.render())));
      return;
    }
    saved = { owner, slug:page?.slug ?? values.slug, version:base+1 };
    toast("새 판을 저장했습니다. 검토 전에는 기존 승인판이 기본으로 보입니다.");
    if (page) await state.render(); else location.hash = address(values);
  } }, h("h2", {}, section ? "문단 편집" : page ? "문서 편집" : "새 개념 문서"), restore,
    page && writable && h("p",{class:"notes"}, base + "판을 바탕으로 새 판을 저장합니다. " +
      (page.approved ? "기존 승인판은 새 판이 승인될 때까지 유지됩니다." : "저장 후 검토를 기다립니다.")),
    h("label", {}, "고정 주소 (예: logos)", slug), h("label", {}, "개념 이름", name),
    h("label", {}, "표제어 (· 또는 쉼표로 구분)", words),
    h("p", { class: "notes" }, "제목은 ##, 강조는 **굵게**, 목록은 - 로 씁니다. [[soul|영혼]] · [[원전:plato-meno:70a#1|메논 70a]] · 각주 [^1]과 별도 줄의 [^1]: 출처"),
    h("div", { role: "group", "aria-label": "본문 서식" },
      [["굵게", "**", "**", "강조"], ["개념 연결", "[[soul|", "]]", "영혼"], ["원전 연결", "[[원전:plato-meno:70a#1|", "]]", "메논 70a"]]
        .map(([label, left, right, sample]) => button(label, () => {
          const start = body.selectionStart, end = body.selectionEnd;
          const value = left + (body.value.slice(start, end) || sample) + right;
          if (body.value.length + value.length - (end - start) > body.maxLength) return toast("본문 길이 제한을 초과합니다.");
          body.setRangeText(value, start, end);
          body.focus();
          body.setSelectionRange(start + left.length, start + value.length - right.length);
          body.dispatchEvent(new Event("input", { bubbles: true }));
        }))),
    h("label", {}, "본문", body), h("label", {}, "수정 요약", summary),
    loadGuest, writable ? h("p", {}, "저장하면 이름과 수정 이력이 공개되고 CC BY-SA 4.0이 적용됩니다. 임시 글은 이 브라우저에 저장됩니다.") :
      h("p", {}, owner ? "미리보기만 가능합니다. 관리자에게 철학 사전 편집 권한을 요청하세요." :
        "이 탭에서만 임시 저장됩니다. 같은 탭에서 로그인한 뒤 이 편집기를 다시 열고 ‘로그인 전 임시 글 불러오기’를 누르세요."),
    writable && importAI, writable && submit, erase, button("취소", () => { if (!submit.disabled) close(); }), message,
    compareSources(complete, pages), h("h3", {}, "미리보기"), preview);
  host.replaceChildren(form);
  state.dirty++;
  (page ? body : slug).focus();
}

function deferredPanel(label, read, render) {
  const content = h("div");
  const panel = h("details", {}, h("summary", {}, label), content);
  let started = false;
  async function load() {
    if (started || !panel.open) return;
    started = true;
    content.replaceChildren(h("p", { role: "status" }, "불러오는 중입니다."));
    try {
      content.replaceChildren(render(await read()));
    } catch {
      started = false;
      content.replaceChildren(h("p", { role: "alert" }, "자료를 불러오지 못했습니다. ", button("다시 시도", load)));
    }
  }
  panel.addEventListener("toggle", load);
  return panel;
}

function historyPanels(latest, edit) {
  let pending;
  function metadata() {
    pending ??= wikiRows("wiki_versions", latest.slug, latest.version).then(rows => {
      if (rows.length !== latest.version || rows.some((r, i) => r.version !== latest.version - i)) {
        throw new Error("판 번호 불일치");
      }
      return rows;
    }).catch(error => { pending = null; throw error; });
    return pending;
  }
  const history = deferredPanel("수정 이력 · " + latest.version + "판", metadata, rows => {
    const list = h("div");
    const more = button("이전 판 더 보기", append);
    let offset = 0;
    function append() {
      for (const v of rows.slice(offset, offset + 30)) {
        const label = v.version + "판 · " + (v.writer?.display_name ?? v.restored_name ?? "초기 수록") +
          " · " + when(v.created_at) + " " + v.summary;
        list.append(deferredPanel(label, () => v.version === latest.version ? latest :
          wikiVersion(latest.slug, v.version), revision => {
          const diff = h("div");
          const text = r => [r.name, r.terms, r.body].join("\n");
          return h("div", {}, h("pre", {}, revision.body), v.version !== latest.version && [
            button("최신 판과 비교", () => diff.replaceChildren(
              h("p", {}, v.version + "판 → " + latest.version + "판"),
              h("pre", {}, diffWords(text(revision), text(latest)).map(part =>
                h(part.type === "add" ? "ins" : part.type === "del" ? "del" : "span", {}, part.text))))),
            edit && button("이 판으로 되돌리기", () => edit(revision)), diff]);
        }));
      }
      offset += 30;
      more.hidden = offset >= rows.length;
    }
    append();
    return h("div", {}, list, more);
  });
  const stats = deferredPanel("편집 기여자", metadata, rows => {
    const people = contributors(rows);
    return h("div", {}, h("p", { class: "notes" }, people.length + "명 · 계정이 연결된 판만 집계합니다."),
      h("ol", {}, people.map(p => h("li", {}, p.name + " · 편집 " + p.edits + "회 · 승인된 판 " +
        p.reviewed + "개 · 마지막 편집 " + p.latest + "판"))));
  });
  return [history, stats];
}

function recentChanges(pages) {
  const catalog = new Map(pages.map(p => [p.slug, p]));
  const list = h("ol");
  const notice = h("p", { role: "status" });
  const more = button("이전 변경 20건", () => load(false));
  const reload = button("변경 내역 새로고침", () => load(true));
  more.hidden = true;
  const panel = h("details", {}, h("summary", {}, "최근 변경 내역"), reload, notice, list, more);
  let offset = 0, through;
  const text = v => [v.name, v.terms, v.body].join("\n");
  function item(v) {
    const prev = v.version - 1;
    const page = catalog.get(v.slug);
    return h("li", {}, h("a", { href: address(page ?? v) }, v.name), " · " + v.version + "판 · ",
      h("span", { class: "badge" }, v.reviewed_at ? "검토 완료" : "검토 대기"),
      h("div", {}, v.writer?.display_name || v.restored_name || "초기 수록", " · ", when(v.created_at)),
      v.summary && h("p", {}, v.summary),
      deferredPanel(prev ? "직전 판과 비교" : "첫 판 보기", () => Promise.all([
        wikiVersion(v.slug, v.version), prev ? wikiVersion(v.slug, prev) : null,
      ]), ([current, before]) => h("pre", {}, before ? diffWords(text(before), text(current)).map(d =>
        h(d.type === "del" ? "del" : d.type === "add" ? "ins" : "span", {}, d.text)) : text(current))));
  }
  async function load(reset) {
    if (reload.disabled) return;
    reload.disabled = more.disabled = true;
    notice.textContent = "변경 내역을 불러오는 중…";
    try {
      const rows = await recentVersions(reset ? 0 : offset, reset ? null : through);
      if (reset) {
        list.replaceChildren();
        offset = 0;
        through = rows[0]?.created_at;
      }
      const entries = rows.slice(0, 20);
      list.append(...entries.map(item));
      offset += entries.length;
      more.hidden = rows.length <= 20;
      notice.textContent = offset ? "최신순 · " + offset + "건 표시" : "변경 내역이 없습니다.";
    } catch { notice.textContent = "변경 내역을 읽지 못했습니다. 다시 시도하세요."; }
    finally { reload.disabled = more.disabled = false; }
  }
  panel.ontoggle = () => { if (panel.open && !offset) load(true); };
  return panel;
}

export async function conceptView(id) {
  const { pages, online, unavailable } = await dictionary();
  const page = pages.find(p => p.slug === id || p.aliases?.includes(id));
  const [follows, newest] = await Promise.all([
    online && state.user ? wikiRows("wiki_following", page?.slug).catch(() => null) : null,
    online && page ? wikiVersion(page.slug).catch(() => null) : null,
  ]);
  const retry = () => button("문서 다시 불러오기", () => {
    if (state.dirty) return toast("먼저 편집을 마치세요.");
    return state.render();
  });
  const watched = new Set(follows?.map(r => r.slug));
  const host = h("div");
  const root = h("section", { class: "wiki" }, h("h1", {}, "철학 개념 사전"),
    !online && h("p", { class: "notes" }, "초기 수록본을 읽고 있습니다. DB 연결 후 공동 편집할 수 있습니다."),
    unavailable && retry(),
    online && state.user && !follows && h("p", { role: "alert" }, "구독 상태를 확인하지 못했습니다. ", retry()),
    h("p", {}, "주제 비교와 직접 인용을 구분합니다. 검토를 마친 판을 먼저 표시합니다."));
  if (!id) {
    const input = h("input", { type: "search", placeholder: "예: 지혜, σοφία, memoria", "aria-label": "철학 개념 검색" });
    const results = h("div"), count = h("p", { role: "status" });
    const searchText = new Map(pages.map(c => [c, fold([c.name, c.terms, c.slug, ...(c.aliases ?? []), c.body, ...(commentary.get(c.slug) ?? [])].join(" "))]));
    const onlyFollowing = h("input", { type: "checkbox" });
    onlyFollowing.addEventListener("change", draw);
    function draw() {
      const query = fold(input.value);
      const matches = pages.filter(c => (!onlyFollowing.checked || watched.has(c.slug)) && searchText.get(c).includes(query));
      count.textContent = matches.length + "개 개념";
      results.replaceChildren(...matches.map(c => h("section", { class: "dash-section" },
        h("h2", {}, h("a", { href: address(c) }, c.name)), h("span", { class: "badge" }, status(c)),
        online && state.user && can("wiki_edit") && (!c.protected || state.admin) &&
          button("최신 판 편집", () => {
            if (state.dirty) return toast("먼저 편집을 마치세요.");
            editing = { slug:c.slug, owner:state.user.id };
            location.hash = address(c);
          }),
        h("p", {}, c.terms), h("p", {}, c.body.split("\n")[0].slice(0, 200)))));
    }
    input.addEventListener("input", draw);
    draw();
    if (online) root.append(recentChanges(pages));
    root.append(input);
    if (pages.length) root.append(button("무작위 개념 읽기", () => {
      if (state.dirty) return toast("편집을 마친 뒤 이동하세요.");
      location.hash = address(pages[Math.floor(Math.random() * pages.length)]);
    }));
    if (follows) root.append(h("label", {}, onlyFollowing, " 구독 중인 문서만"));
    if (online && !state.blocked) {
      root.append(button("새 문서", () => editor(host, pages)),
        h("p", { class: "notes" }, "개념을 열고 최신 판을 편집하세요. 공개 저장에는 로그인과 철학 사전 편집 권한이 필요합니다."));
    }
    if (online && state.admin) {
      const reports = await wikiRows("wiki_notes").catch(() => null);
      if (!reports) root.append(h("p", { role: "alert" }, "신고함을 불러오지 못했습니다. ", retry()));
      else root.append(h("details", {}, h("summary", {}, "관리자 신고함 · " + reports.length),
        reports.map(n => h("p", {}, h("a", { href: address(n) }, n.slug + " · " + n.version + "판"),
          " ", n.body, button("처리 완료", () => act("close", { p_id: n.id }))))));
    }
    root.append(host, count, results);
    return [root];
  }
  root.append(h("a", { href: "#/concepts" }, "전체 개념"));
  if (!page) return [root, h("p", {}, "문서를 찾을 수 없습니다.")];
  if (id !== currentSlug(page)) {
    root.append(h("p", { class: "notes" }, "이전 주소로 열었습니다. ", h("a", { href: address(page) }, "현재 주소 열기")));
  }
  if (follows) {
    const toggle = button(watched.has(page.slug) ? "구독 해제" : "문서 구독", async () => {
      toggle.disabled = true;
      const on = !watched.has(page.slug);
      try {
        await wikiCall("follow", { p_slug: page.slug, p_on: on });
        if (on) watched.add(page.slug); else watched.delete(page.slug);
        toggle.textContent = on ? "구독 해제" : "문서 구독";
        toast(on ? "편집·승인·토론 소식을 알림함에서 확인하세요." : "구독을 해제했습니다.");
      } catch (e) { alert(explain(e)); }
      finally { toggle.disabled = false; }
    });
    root.append(toggle);
  }
  const historyReady = online && newest?.version === page.latest;
  if (historyReady && state.admin) root.append(button("주소 이동", async () => {
    if (state.dirty) return toast("먼저 편집을 마치세요.");
    const next = prompt("새 주소를 입력하세요. 이전 주소도 유지됩니다.", currentSlug(page))?.trim();
    if (!next || next === currentSlug(page)) return;
    try {
      await wikiCall("move", { p_slug: page.slug, p_from: currentSlug(page), p_to: next });
      location.hash = "#/concepts/" + next;
    } catch (e) { alert(explain(e)); }
  }));
  if (online && !historyReady) root.append(h("p", { role: "alert" },
    "수정 이력을 확인하지 못해 읽기 전용으로 표시합니다. ", retry()));
  const latest = historyReady ? newest : page;
  const edit = historyReady && state.user && can("wiki_edit") && (!page.protected || state.admin)
    ? v => editor(host, pages, page, v) : null;
  const display = h("div");
  let current;
  function show(v) {
    current = v.version;
    const parts = edit && current === page.latest && sections(v.body);
    display.replaceChildren(h("div", {}, h("h2", {}, v.name), h("p", {}, v.version + "판 · " + (v.version === page.approved ? "검토 완료" : "검토 대기")),
      h("div", { class: "links" }, terms(v).map(t => h("a", { href: "#/terms/" + encodeURIComponent(t) }, t + " 용례"))),
      renderBody(v.body, pages),
      commentary.has(page.slug) && h("aside", {class:"guide-note"}, h("h3", {}, "함께 읽기 · 사전 본문과 별도인 해설"), commentary.get(page.slug).map(line => h("p", {}, line))),
      parts && parts.length > 1 && h("details", {}, h("summary", {}, "문단별 편집"),
        h("ol", {}, parts.map(part => h("li", {}, button("이 문단 편집", () =>
          editor(host, pages, page, v, part)), part.value.slice(0, 100))))),
      checkText(v.body, pages).map(w => h("p", { class: "notes" }, w)),
      compareSources(() => v.body, pages), graph(v, pages),
      historyReady && canReview() && current === page.latest && current !== page.approved &&
        latest.author_id !== state.user?.id && (!page.protected || state.admin) &&
        button("이 판 승인", () => {
          if (confirm(current + "판을 기본으로 공개할까요?")) moderate(page, "approve");
        })));
  }
  const justSaved = saved?.owner === state.user?.id && saved?.slug === page.slug && saved.version === latest.version;
  if (justSaved) saved = null;
  if (page.protected && !state.admin) root.append(h("p", {class:"notes"}, "관리자가 편집을 보호한 문서입니다. 보호 해제를 요청하세요."));
  else if (state.blocked) root.append(h("p", {class:"notes"}, "이 계정은 편집이 제한되어 있습니다."));
  else if (edit && page.approved === latest.version) root.append(h("p", {class:"notes"},
    "검토가 완료된 문서도 수정할 수 있습니다. 최신 판 편집을 눌러 새 판을 작성하세요."));
  if (latest.version !== page.version) root.append(h("p", {class:"notes"},
    "공개 승인판은 " + page.version + "판입니다. 최신 " + latest.version + "판은 검토 대기 중입니다."));
  show(justSaved ? latest : page);
  if (editing?.slug === page.slug && editing.owner === state.user?.id) {
    editing = null;
    if (edit) requestAnimationFrame(() => {
      if (host.isConnected && !state.dirty) edit(latest);
    });
  }
  if (latest.version !== page.version) root.append(button("최신 편집판", () => show(latest)), button("승인판", () => show(page)));
  if (edit) root.append(button("최신 판 편집", () => edit(latest)));
  else if (historyReady && !state.blocked && !page.protected) root.append(
    button("문서 편집", () => editor(host, pages, page, latest)),
    h("p", { class: "notes" }, state.user ? "미리보기만 가능합니다. 관리자에게 철학 사전 편집 권한을 요청하세요." : "로그인 전에도 수정하고 미리 볼 수 있습니다."));
  if (historyReady && state.admin) root.append(button(page.protected ? "보호 해제" : "편집 보호", () =>
    moderate(page, page.protected ? "unlock" : "lock")));
  root.append(host, display);
  if (historyReady) {
    root.append(...historyPanels(latest, edit));
    const talk = h("div");
    root.append(talk);
    async function loadDiscussion() {
      talk.replaceChildren(h("p", { role: "status" }, "토론을 불러오는 중입니다."));
      try {
        const notes = await wikiRows("wiki_notes", page.slug);
        talk.replaceChildren(discussion(page, notes, () => current, loadDiscussion));
      } catch {
        talk.replaceChildren(h("p", { role: "alert" }, "토론을 불러오지 못했습니다. ",
          button("토론 다시 불러오기", loadDiscussion)));
      }
    }
    void loadDiscussion();
  }
  return [root];
}

async function act(name, args) {
  if (state.dirty) return toast("먼저 편집을 저장하거나 취소하세요.");
  try {
    const source = location.hash;
    await wikiCall(name, args);
    if (source !== location.hash) return;
    if (state.dirty) return toast("처리했습니다. 작성 중인 글을 마친 후 화면을 새로고침하세요.");
    await state.render();
  } catch (e) { alert(explain(e, "처리 실패")); }
}

function moderate(page, action) {
  return act("moderate", { p_slug: page.slug, p_version: page.latest, p_action: action });
}

function discussion(page, notes, current, reload) {
  const panel = h("section", {}, h("h3", {}, "문서 토론"));
  const writable = state.user && can("comment");
  function message(n) {
    return h("p", {}, h("strong", {}, n.writer?.display_name ?? n.restored_name ?? "기여자"),
      " · " + n.version + "판 · " + when(n.created_at), h("br"), n.body, " ",
      (state.admin || (state.user && state.user.id === n.author_id)) && button("숨기기", () => {
        if (confirm("이 글을 숨길까요? 공개 답글은 유지됩니다.")) act("close", { p_id: n.id });
      }));
  }
  function composer(parent = null) {
    const input = h("textarea", { required: true, maxlength: 2000, "aria-label": parent ? "답글 내용" : "공개 토론 내용" });
    const owner = state.user.id;
    const notice = h("p", { role: "status" });
    const send = h("button", {}, parent ? "현재 판에 답글 저장" : "현재 표시된 판에 공개 댓글 남기기");
    let dirty = false;
    function track() {
      const next = input.value.length > 0;
      if (next !== dirty) state.dirty = Math.max(0, state.dirty + (next ? 1 : -1));
      dirty = next;
    }
    input.addEventListener("input", track);
    return h("form", { class: "wiki-form", onsubmit: async e => {
      e.preventDefault();
      if (send.disabled || state.user?.id !== owner) return;
      if (!input.value.trim()) {
        notice.textContent = "내용을 입력하세요.";
        return;
      }
      send.disabled = input.readOnly = true;
      notice.textContent = "저장 중입니다.";
      try {
        await wikiCall("post", { p_slug: page.slug, p_version: current(), p_body: input.value, p_report: false,
          ...(parent ? { p_parent: parent } : {}) });
      } catch (error) {
        notice.textContent = explain(error, "저장 실패");
        return;
      } finally {
        send.disabled = input.readOnly = false;
      }
      if (!input.isConnected) return;
      input.value = "";
      track();
      const hasDraft = () => [...panel.querySelectorAll("textarea")].some(t => t.value);
      if (hasDraft()) {
        notice.replaceChildren("저장했습니다. 다른 토론 글을 마친 뒤 목록을 새로고침해 주세요. ",
          button("토론 목록 새로고침", () => hasDraft() ? toast("작성 중인 토론 글이 있습니다.") : reload()));
      } else {
        await reload();
      }
    } }, input, send, notice);
  }
  for (const { root, replies } of threads(notes)) {
    panel.append(h("article", { class: "dash-section" }, message(root),
      replies.length > 0 && h("ol", {}, replies.map(n => h("li", {}, message(n)))),
      writable && !root.parent_id && h("details", {}, h("summary", {}, "답글 쓰기"), composer(root.id))));
  }
  if (writable) panel.append(composer());
  if (state.user && can("report")) panel.append(button("현재 판 신고", async () => {
    const reason = prompt("관리자만 볼 수 있는 신고 사유를 적어 주세요.")?.trim();
    if (!reason) return;
    try {
      await wikiCall("post", { p_slug: page.slug, p_version: current(), p_body: reason, p_report: true });
      toast("신고를 접수했습니다.");
    } catch (e) { alert(explain(e)); }
  }));
  return panel;
}
