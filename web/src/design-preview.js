import { db } from "./data.js";
import { h } from "./dom.js";
import { state } from "./state.js";
import { login } from "./auth.js";

export const previewHost = "lykeion-web-staging.orthophlox.workers.dev";
let current;
export function clearDesign() {
  if (!current) return;
  document.adoptedStyleSheets = document.adoptedStyleSheets.filter(sheet => sheet !== current);
  document.querySelector('header nav a[href="#/"]')?.removeAttribute("aria-current");
  current = null;
}

export async function designPreview(home, active) {
  const owner = state.user?.id;
  const message = text => [h("h1", {}, "디자인 시안"), h("p", {}, text)];
  if (!db || !owner) return [...message("슈퍼어드민 계정으로 로그인해 주세요."),
    db && h("button", {type:"button", onclick:login}, "Google 계정으로 계속")];
  const deny = message("슈퍼어드민만 볼 수 있습니다.");
  const retry = [...message("권한을 확인하지 못했습니다."), h("button",{onclick:() => state.render()}, "다시 시도")];
  try {
    const {data:{session}} = await db.auth.getSession();
    if (!session || session.user.id !== owner) return deny;
    const response = await fetch("/data/design-preview", {
      headers:{Authorization:"Bearer " + session.access_token}, cache:"no-store",
      redirect:"error", signal:AbortSignal.timeout(16000)
    });
    if ([401,403].includes(response.status)) return deny;
    if (!response.ok || !response.headers.get("content-type")?.startsWith("text/css")) return retry;
    const css = await response.text();
    if (!active() || owner !== state.user?.id) return deny;
    const view = await home();
    if (!active() || owner !== state.user?.id) return deny;
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(css);
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
    current = sheet;
    document.querySelector('header nav a[href="#/"]')?.setAttribute("aria-current","page");
    return [...view, h("a", {href:"#/"}, "시안 닫기")];
  } catch { return retry; }
}
