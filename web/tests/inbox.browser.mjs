import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";

const modules = Object.fromEntries(await Promise.all(["inbox.js", "dom.js", "state.js"].map(async (name) =>
  [name, await readFile(new URL("../src/" + name, import.meta.url), "utf8")])));
modules["comments.js"] = 'export const KINDS = { talk: "토론", grammar: "문법 주석", history: "역사 주석", philosophy: "철학 주석", proposal: "번역안" };';
modules["data.js"] = `
export const db = {};
export const listWorks = async () => {
  if (location.search) throw Error("catalog unavailable");
  return [{ slug: "plato-crito", title_ko: "크리톤" }, { slug: "plato-apologia-socratis", title_ko: "소크라테스의 변명" }];
};
export const myActivity = async () => location.search.includes("empty") ? [] : [
  { kind: "adopted", work_slug: "plato-crito", ref: "43a#1", actor: "나", body: "정의와 법", at: "2026-01-03T00:00:00Z" },
  { kind: "resource", work_slug: "plato-apologia-socratis", ref: "", actor: "김 연구자", body: "새 판본", at: "2026-01-02T00:00:00Z" },
  { kind: "grammar", work_slug: "plato-crito", ref: "44a#2", actor: "이 연구자", body: "격 설명", at: "2026-01-01T00:00:00Z" },
  { kind: "revision", work_slug: "unknown", ref: "1", actor: "홍 연구자", body: "새 번역", at: "2025-12-31T00:00:00Z" },
];`;
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 360, height: 700 } });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("http://inbox.test/**", async (route) => {
    const path = new URL(route.request().url()).pathname.slice(1);
    if (Object.hasOwn(modules, path)) return route.fulfill({ contentType: "text/javascript", body: modules[path] });
    return route.fulfill({ contentType: "text/html", body: `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width">
      <body><span id="inbox-count">(2)</span><script type="module">
      import { inboxView } from "./inbox.js";
      import { state } from "./state.js";
      state.user = { id: "user-1" };
      localStorage.setItem("lyceum.seen.user-1", "2026-01-01T00:00:00Z");
      localStorage.setItem("lyceum.seen.other", "2025-01-01T00:00:00Z");
      document.body.append(...await inboxView());
      </script></body>` });
  });

  await page.goto("http://inbox.test/");
  const status = page.getByRole("status");
  await status.waitFor();
  const query = page.getByRole("searchbox", { name: "알림 검색" });
  const filter = page.getByRole("combobox", { name: "알림 유형" });
  const visible = page.locator(".recent > li:visible");
  assert.equal(await status.textContent(), "최근 알림 4건 중 4건 표시");
  assert.equal(await page.getByText("새 알림", { exact: true }).count(), 2);
  assert.equal(await page.locator("#inbox-count").textContent(), "");
  assert.deepEqual(await page.evaluate(() => [localStorage.getItem("lyceum.seen.user-1"), localStorage.getItem("lyceum.seen.other")]),
    ["2026-01-03T00:00:00Z", "2025-01-01T00:00:00Z"]);
  assert.equal(await page.getByRole("link", { name: "크리톤 · 43a" }).getAttribute("href"), "#/w/plato-crito/at/43a%231");
  assert.equal(await page.getByRole("link", { name: "소크라테스의 변명 · 읽을거리" }).getAttribute("href"), "#/reading/plato-apologia-socratis");
  await page.getByRole("link", { name: "unknown · 1" }).waitFor();

  await query.fill("크리톤 44a#2");
  assert.equal(await visible.count(), 1);
  assert.match(await visible.first().textContent(), /격 설명/);
  await filter.selectOption("adopted");
  assert.equal(await visible.count(), 0);
  await page.getByText("조건에 맞는 알림이 없습니다.").waitFor();
  await page.getByRole("button", { name: "필터 초기화" }).click();
  assert.equal(await visible.count(), 4);
  assert.ok(await query.evaluate(el => document.activeElement === el));
  await query.fill("김 연구자 판본");
  await filter.selectOption("resource");
  assert.equal(await status.textContent(), "최근 알림 4건 중 1건 표시");
  assert.equal(await visible.count(), 1);

  // 작품 목록 오류가 있으면 작품 식별자를 표시하고 기존 링크 및 검색을 유지한다.
  await page.goto("http://inbox.test/?catalog=fail");
  await status.waitFor();
  await query.fill("PLATO-CRITO");
  assert.equal(await visible.count(), 2);
  await page.getByRole("link", { name: "plato-crito · 43a" }).waitFor();
  await page.goto("http://inbox.test/?empty");
  await status.waitFor();
  assert.equal(await status.textContent(), "최근 알림 0건 중 0건 표시");
  await page.getByText(/아직 알림이 없습니다/).waitFor();
  assert.equal(await page.getByRole("button", { name: "필터 초기화" }).isDisabled(), true);
  assert.deepEqual(errors, []);
  console.log("INBOX BROWSER TEST PASSED");
} finally {
  await browser.close();
}
