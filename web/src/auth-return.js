import { rowLink } from "./dom.js";
import { paragraphLink, readingReference } from "./reading-position.js";

const KEY = "lykeion.login-return";
const MAX_AGE = 30 * 60 * 1000;
const safe = (hash) => typeof hash === "string" && hash.startsWith("#/") && hash.length <= 2000;

export function rememberLoginReturn(storage, hash, now = Date.now()) {
  try {
    if (safe(hash)) storage.setItem(KEY, JSON.stringify({ hash, now }));
    else storage.removeItem(KEY);
  } catch { /* 로그인은 브라우저 저장소 없이도 동작한다. */ }
}

export function takeLoginReturn(storage, now = Date.now()) {
  try {
    const value = JSON.parse(storage.getItem(KEY));
    storage.removeItem(KEY);
    const age = now - value?.now;
    if (safe(value?.hash) && age >= 0 && age <= MAX_AGE) return value.hash;
  } catch { /* 주소는 로그인 성공 전후에 한 번만 사용한다. */ }
  return "";
}

export function readingReturnHash(hash, list, viewportHeight) {
  if (!list || !/^#\/(?:w|read)\//.test(hash)) return hash;
  const anchor = readingReference(list.querySelectorAll("article[data-ref], section[data-ref]"), viewportHeight);
  const slug = list.dataset.slug;
  if (!anchor || !slug) return hash;
  return hash.startsWith("#/read/") ? paragraphLink(slug, anchor) : rowLink(slug, anchor);
}
