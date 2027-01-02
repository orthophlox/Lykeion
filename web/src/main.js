import { previewHost, designPreview, clearDesign } from "./design-preview.js";
import { resetReader, mountReader, savePrevious, previousLink } from "./reader-navigation.js";
import { restoreLogin, clearLogin } from "./login-return.js";
import { contributorView } from "./community.js";
import { authorView } from "./authors.js";
import { parallelView } from "./parallel.js";
import { conceptView } from "./wiki.js";
// 시작점: 주소(#/...)에 따라 화면을 고르고, 로그인 상태를 반영한다.
//   home.js 첫 화면 | views.js 본문·최근 | translation.js 번역 칸 | lexicon.js 단어 분석
//   reading.js 바로가기·운율 | bulk.js 여러 줄 편집 | comments.js 토론
//   search.js 검색·사전 | glossary.js 표기·핵심어 | catalog.js 작품 순서·태그 | catalog-admin.js 작품 정리 | review.js 검토 현황 | export.js 인쇄·EPUB | bibliography.js 국역본·읽을거리 | grammar.js 문법서
//   flow.js 문단 단위 보기 | terms.js 핵심어 색인 | inbox.js 알림 | actions.js 인용·신고
//   layout.js 화면 배치     | layout-editor.js 배치 편집 | menu.js 상단 드롭다운
//   work.js 작품 개요·표지 | sections.js 목차 | marks.js 읽던 자리·책갈피 | me.js 마이페이지 | mine.js 내 기여 | check.js 용어 점검 | admin-extra.js 작품 추가·기록 연결
//   admin.js 차단·롤백      | auth.js 로그인         | data.js DB와 파일 접근
import { adminView } from "./admin.js";
import { itAdminView } from "./it-admin.js";
import { dashboardView } from "./dashboard.js";
import { catalogView } from "./catalog-admin.js";
import { checkView } from "./check.js";
import { damagedView } from "./damaged.js";
import { marksView } from "./marks.js";
import { mineView } from "./mine.js";
import { meView } from "./me.js";
import { renderAuth, setupAuth } from "./auth.js";
import { setupMenus } from "./menu.js";
import { flowView } from "./flow.js";
import { inboxView, refreshInbox } from "./inbox.js";
import { homeView } from "./home.js";
import { readingView } from "./bibliography.js";
import { badges, db, ensureProfile, listWorks, myStatus } from "./data.js";
import { h } from "./dom.js";
import { printView } from "./export.js";
import { glossaryView } from "./glossary.js";
import { layoutView } from "./layout-editor.js";
import { refreshLayout } from "./layout.js";
import { closeLexicon } from "./lexicon.js";
import { reviewView } from "./review.js";
import { revisionView } from "./revision-view.js";
import { searchView, enterSearchLink } from "./search.js";
import { setupPrefs } from "./prefs.js";
import { setupTheme } from "./theme.js";
import { accountStatusNotice, defaultPerms, state } from "./state.js";
import { overviewView } from "./work.js";
import { recentView, workView } from "./views.js";
import OLD_SLUGS from "./old-slugs.json";

// 다른 사이트가 이 화면을 액자(iframe)에 넣고 버튼을 누르게 속이는 공격을 막는다.
// (GitHub Pages는 X-Frame-Options 헤더를 설정할 수 없다.)
if (window.top !== window.self) {
  document.body.textContent = "다른 사이트 안에서는 Ex ArchivO를 열 수 없습니다.";
  throw new Error("framed");
}

const app = document.querySelector("#app");
document.querySelector(".skip-main").addEventListener("click", () => { app.focus(); app.scrollIntoView(); });
const WORK_PAGES = ["w", "work", "read", "reading", "print", "revision"];

// 주소: #/work/<작품> (개요) · #/w/<작품>[/<쪽>|/at/<ref>] · #/print/<작품> · #/reading/<작품> · #/read/<작품> · #/terms[/<표제어>] · #/catalog · #/tag/<태그> · #/inbox · #/search[/<말>[/<범위>]] · #/glossary · #/review · #/recent · #/marks · #/mine · #/me · #/check · #/damaged[/<작품>[/<쪽>]] · #/layout · #/admin
function route() {
  const [, name, first, second, third] = location.hash.split("/");
  const decode = (part) => decodeURIComponent(part ?? "");
  // 영어였던 옛 작품 주소는 새 주소로 바꾼다.
  if (WORK_PAGES.includes(name) && Object.hasOwn(OLD_SLUGS, decode(first))) {
    location.replace("#/" + [name, OLD_SLUGS[decode(first)], second, third].filter((x) => x !== undefined).join("/"));
    return route();
  }
  if (name === "w" && first) {
    return workView(decode(first), Math.max(1, Number(second) || 1), second === "at" ? decode(third) : "");
  }
  if (name === "contributor") return contributorView(decode(first));
  if (name === "author") return authorView(decode(first));
  if (name === "parallel") return parallelView(decode(first), decode(second));
  if (name === "work" && first) return overviewView(decode(first));
  if (name === "revision" && first) return revisionView(decode(first), decode(second), decode(third));
  if (name === "read" && first) return flowView(decode(first), second === "at" ? decode(third) : "");
  if (name === "concepts") return conceptView(first);
  if (name === "terms") return glossaryView(decode(first));
  if (name === "dict") return searchView(decode(first), ""); // 예전 사전 주소
  if (name === "catalog") return catalogView();
  if (name === "dashboard") return dashboardView();
  if (name === "inbox") return inboxView();
  if (name === "reading" && first) return readingView(decode(first), decode(second));
  if (name === "print" && first) return printView(decode(first));
  if (name === "search") return searchView(decode(first), decode(second), decode(third));
  if (name === "glossary") return glossaryView();
  if (name === "review") return reviewView();
  if (name === "recent") return recentView();
  if (name === "layout") return layoutView();
  if (name === "marks") return marksView();
  if (name === "mine") return mineView();
  if (name === "me") return meView();
  if (name === "check") return checkView();
  if (name === "damaged") return damagedView(decode(first), second);
  if (name === "tag") return homeView(decode(first));
  if (name === "it-admin") return itAdminView();
  return name === "admin" ? adminView() : homeView();
}

let ticket = 0;
let shown = "";
async function render() {
  const mine = ++ticket;
  try {
    clearDesign();
    const view = location.hostname === previewHost && location.hash === "#/design"
      ? await designPreview(homeView, () => mine === ticket && location.hash === "#/design")
      : await route();
    if (mine !== ticket) return; // 늦게 도착한 이전 화면은 버린다
    state.dirty = 0;
    app.replaceChildren(...view.flat().filter(Boolean));
    if (!app.querySelector(".reader-step") && !location.hash.startsWith("#/print/")) {
      const back = previousLink();
      if (back) app.prepend(back);
    }
    setTitle();
    const section = location.hash.split("/")[1] || "";
    app.dataset.view = section || "home";
    const group = { dict:"search", terms:"glossary", me:"marks", mine:"marks", inbox:"marks",
      work:"", w:"", read:"", reading:"", dashboard:"", tag:"", author:"", parallel:"", catalog:"" };
    const current = "#/" + (Object.hasOwn(group, section) ? group[section] : section);
    for (const link of document.querySelectorAll("header nav a")) {
      if (link.hash === current) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    }
    // 주소가 바뀌었을 때만 화면을 옮긴다. 저장 뒤 다시 그릴 때는 읽던 자리를 지킨다.
    if (shown !== location.hash) {
      shown = location.hash;
      const target = app.querySelector(".target");
      if (target?.matches(".flow > section")) {
        target.focus({ preventScroll: true });
        target.scrollIntoView({ block: "start" });
      } else if (target) target.scrollIntoView({ block: "center" });
      else window.scrollTo(0, 0);
    }
    mountReader();
  } catch (error) {
    const [, name, slug] = location.hash.split("/");
    // 없는 작품의 주소면 파일 이름이 섞인 오류 대신 안내를 보인다.
    const missing = WORK_PAGES.includes(name) && slug
      && await listWorks().then((works) => !works.some((w) => w.slug === decodeURIComponent(slug))).catch(() => false);
    if (mine !== ticket) return;
    app.replaceChildren(...(missing
      ? [h("h1", {}, "없는 작품입니다"), h("p", {}, "주소가 바뀌었거나 잘못 적혔습니다. ", h("a", { href: "#/" }, "작품 목록 보기"))]
      : [h("p", { class: "error", role: "alert" }, `오류: ${error.message}`),
        h("button", { type: "button", onclick: event => {
          event.currentTarget.disabled = true;
          render();
        } }, "화면 다시 불러오기")]));
  }
}

// 브라우저 탭 제목: "소크라테스의 변명 24b — Ex ArchivO". 여러 탭을 구별할 수 있게.
const HOME_TITLE = document.title;
function setTitle() {
  const heading = location.hash.split("/")[1] ? app.querySelector("h1")?.textContent : "";
  const row = app.querySelector(".line.target, .flow > section.target") ?? app.querySelector(".rows[data-slug] article");
  const ref = row ? ` ${(row.dataset.anchorRef ?? row.dataset.ref).split("#")[0]}` : "";
  document.title = heading ? `${heading}${ref} — Ex ArchivO` : HOME_TITLE;
}

// 쓰던 글이 있는 채로 다른 화면으로 가려 하면 먼저 묻는다.
const unsaved = () => [...app.querySelectorAll("textarea")].some((t) => t.value !== t.defaultValue);
function navigate() {
  if (location.hash !== shown && unsaved() && !confirm("저장하지 않은 글이 있습니다. 이 화면을 나갈까요?")) {
    history.replaceState(null, "", shown || location.pathname); // hashchange를 다시 일으키지 않는다
    return;
  }
  savePrevious();
  enterSearchLink();
  closeLexicon();
  render();
  refreshBadges();
}

// 메뉴의 알림 숫자: 관리(신고), 검토(검토를 기다리는 줄). 화면을 옮길 때마다 갱신한다.
async function refreshBadges() {
  if (!db) return;
  const count = state.user ? await badges().catch(() => null) : null;
  const show = (selector, text) => { document.querySelector(selector).textContent = text; };
  show("#admin-badge", count && count.reports ? `(${count.reports})` : "");
  show("#admin-count", count ? [count.reports && `신고 ${count.reports}`].filter(Boolean).join(" · ") : "");
  show("#review-count", count?.review ? String(count.review) : "");
}

// 상단 안내문. null이면 숨긴다.
function banner(text) {
  const element = document.querySelector("#banner");
  element.hidden = !text;
  element.textContent = text ?? "";
}

function applyStatus({ role, admin, it_admin = false, superadmin = false, blocked, name = null, since = null, passed = 0, need = 0, perms = defaultPerms(role) }) {
  Object.assign(state, { role, admin, itAdmin: it_admin && !blocked, superadmin: superadmin && !blocked, blocked, name, since, passed, need, perms });
  showAdminMenu(admin, state.itAdmin);
}

// DB가 없으면 누구나 자기 브라우저에서 화면 배치를 시험한다.
function showAdminMenu(admin, itAdmin = false) {
  document.querySelector('#it-admin-link').hidden = !itAdmin;
  document.querySelector("#admin-link").hidden = !admin;
  document.querySelector("#layout-link").hidden = Boolean(db) && !admin;
  document.querySelector("#catalog-link").hidden = Boolean(db) && !admin;
  document.querySelector("#admin-menu").hidden = Boolean(db) && !admin && !itAdmin;
}

showAdminMenu(false);
setupMenus();
if (db) setupAuth();
if (!db) banner("읽기 전용 미리보기입니다. Supabase를 연결하면 로그인과 수정이 켜집니다.");
window.addEventListener("hashchange", navigate);
setupPrefs(document.querySelector("#prefs-button"), setupTheme());
window.addEventListener("beforeunload", (event) => { if (state.dirty > 0) event.preventDefault(); });

if (db) {
  db.auth.onAuthStateChange((_event, session) => {
    const next = session?.user ?? null;
    const changed = next?.id !== state.user?.id;
    if (changed) {
      resetReader();
      if (location.hash === "#/design") {
        clearDesign();
        app.replaceChildren();
      }
    }
    if (changed && next) restoreLogin();
    if (_event === "SIGNED_OUT") clearLogin();
    state.user = next;
    renderAuth();
    if (changed) {
      applyStatus({ role: "pending", admin: false, blocked: false });
      banner(null);
    }
    // 콜백 안에서 바로 호출하면 supabase-js가 교착될 수 있어 미룬다.
    if (changed && state.user) setTimeout(async () => {
      try {
        await ensureProfile();
        const status = await myStatus(); // 화면 표시용. 권한은 DB가 다시 검사한다.
        applyStatus(status);
        renderAuth();
        banner(accountStatusNotice(state));
        if (state.dirty === 0) render();
        await refreshInbox();
        await refreshBadges();
      } catch (error) {
        console.warn(error.message);
      }
    });
    // 토큰 갱신 때는 다시 그리지 않는다. 편집 중인 글이 사라지지 않게 한다.
    if (changed && state.dirty === 0) render();
  });
}
if (location.hostname === previewHost) {
  window.addEventListener("pagehide", () => {
    if (location.hash === "#/design") { ticket++; clearDesign(); app.replaceChildren(); }
  });
  window.addEventListener("pageshow", e => { if (e.persisted && location.hash === "#/design") render(); });
  document.addEventListener("visibilitychange", () => {
    if (location.hash !== "#/design") return;
    if (document.hidden) { ticket++; clearDesign(); app.replaceChildren(); }
    else render();
  });
}
state.render = render;
renderAuth();
refreshLayout().then(render);
