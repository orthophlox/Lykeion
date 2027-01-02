const key = "exarchivo.login.return";
export function rememberLogin(href) {
  try { sessionStorage.setItem(key, JSON.stringify({ href, at: Date.now() })); } catch { /* 로그인은 계속한다. */ }
}
export function clearLogin() {
  try { sessionStorage.removeItem(key); } catch { /* 저장소 차단 */ }
}
export function restoreLogin() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(key));
    clearLogin();
    if (!saved || (location.hash && location.hash !== "#/") ||
        !Number.isFinite(saved.at) || Math.abs(Date.now() - saved.at) > 15 * 60 * 1000 ||
        typeof saved.href !== "string" || saved.href.length > 4096 ||
        !/^#\/[a-z]+(?:\/[^#\s]*)?$/.test(saved.href)) return;
    decodeURIComponent(saved.href);
    history.replaceState(null, "", saved.href);
  } catch { /* 손상된 주소는 복원하지 않는다. */ }
}
