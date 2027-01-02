import { h } from "./dom.js";

// Never forward raw hashes, query strings, document titles or form values.
const sections = new Set(["work","w","read","author","concepts","glossary","terms","dict","search","reading","parallel","dashboard"]);
const key = "exarchivo.analytics.v1";
let current = "", last = "", frame, ready = false, permitted = false;

function send() {
  if (!permitted || !ready || !current || last === current) return;
  frame.contentWindow.postMessage({ section: current }, location.origin);
  last = current;
}

export function trackView() {
  const name = location.hash.split("/")[1];
  current = !location.hash || location.hash === "#/" ? "home" : sections.has(name) ? name : "";
  if (!current) last = "";
  send();
}

export function setupAnalytics() {
  if (!document.querySelector('meta[name="exarchivo-ga"]') || location.origin !== "https://exarchivo.com") return;
  const settings = h("button", { type: "button", onclick: () => { panel.hidden = false; yes.focus(); } }, "방문 통계 설정");
  const yes = h("button", { type: "button", onclick: () => choose("yes") }, "동의");
  const no = h("button", { type: "button", onclick: () => choose("no") }, "거부");
  const panel = h("section", { "aria-label": "방문 통계 동의" },
    "선택 사항 · Google Analytics 쿠키로 화면 유형별 방문 수를 집계합니다. 거부해도 모든 기능을 사용할 수 있습니다. ",
    h("a", { href: "./privacy.html" }, "개인정보 안내"), " ", yes, " ", no);
  document.querySelector("footer").append(" ", settings);
  document.querySelector("header").after(panel);
  function apply(value) {
    panel.hidden = value === "yes" || value === "no";
    permitted = value === "yes";
    settings.textContent = "방문 통계 설정 · " + (permitted ? "동의" : "꺼짐");
    if (!permitted) {
      frame?.remove();
      frame = null;
      ready = false;
      last = "";
      if (value === "no") for (const cookie of document.cookie.split(";")) {
        const name = cookie.split("=")[0].trim();
        if (/^_ga(?:_[A-Z0-9]+)?$/.test(name)) {
          document.cookie = name + "=; Max-Age=0; Path=/; Secure";
          document.cookie = name + "=; Max-Age=0; Domain=exarchivo.com; Path=/; Secure";
        }
      }
    } else if (!frame) {
      frame = h("iframe", { hidden: true, title: "방문 통계", referrerpolicy: "no-referrer", src: "./stats.html" });
      document.body.append(frame);
    }
  }
  function choose(value) {
    try { localStorage.setItem(key,value); } catch { /* This page only. */ }
    apply(value);
    settings.focus({ preventScroll: true });
  }
  window.addEventListener("message", event => {
    if (event.origin === location.origin && event.source === frame?.contentWindow && event.data === "stats-ready") {
      ready = true;
      send();
    }
  });
  window.addEventListener("storage", event => {
    if (event.key === key || event.key === null) apply(event.newValue);
  });
  try { apply(localStorage.getItem(key)); } catch { apply(null); }
}
