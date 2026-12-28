import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";

const modules = Object.fromEntries(await Promise.all(
  ["marks.js", "marks-list.js", "reading-position.js", "dom.js", "state.js", "messages.js"].map(async (name) =>
    [name, await readFile(new URL("../src/" + name, import.meta.url), "utf8")])
));
modules["data.js"] = `
export const db = {};
const key = "test.marks";
const params = new URLSearchParams(location.search);
const initial = [
  { id: "p1", slug: "plato-crito", ref: "43a#1", memo: "정의" },
  { id: "p2", slug: "plato-apologia-socratis", ref: "17a#2", memo: "변론" }
];
const stored = () => JSON.parse(localStorage.getItem(key) ?? JSON.stringify(initial));
export const listMarks = async () => {
  if (params.has("marksFail")) throw Error("bookmarks unavailable");
  return stored();
};
export const listWorks = async () => {
  if (params.has("catalogFail")) throw Error("catalog unavailable");
  return [{slug:"plato-crito", title_ko:"크리톤"}, {slug:"plato-apologia-socratis", title_ko:"소크라테스의 변명"}];
};
export const setMark = async (mark, on, memo) => {
  const rest = stored().filter(m => m.id !== mark.id);
  localStorage.setItem(key, JSON.stringify(on ? [{...mark, memo}, ...rest] : rest));
};`;

// 모의 페이지에 빠진 ES 모듈이 있으면 30초 뒤 화면 타임아웃이 아니라 원인을 바로 보고한다.
for (const [name, source] of Object.entries(modules)) {
  for (const [, dependency] of source.matchAll(/from\s+["']\.\/([^"']+)["']/g)) {
    assert.ok(Object.hasOwn(modules, dependency), `${name}: missing fixture module ${dependency}`);
  }
}

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 360, height: 700 } });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("http://marks.test/**", async (route) => {
    const path = new URL(route.request().url()).pathname.slice(1);
    if (Object.hasOwn(modules, path)) return route.fulfill({ contentType: "text/javascript", body: modules[path] });
    if (path.endsWith(".js")) return route.fulfill({ status: 404, contentType: "text/plain", body: `Missing fixture module: ${path}` });
    return route.fulfill({ contentType: "text/html", body: `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width">
      <body><script type="module">
      import { marksView } from "./marks.js";
      import { state } from "./state.js";
      if (!location.search.includes("loggedOut")) state.user = { id: "test-user" };
      try { document.body.append(...(await marksView()).flat().filter(Boolean)); }
      catch (error) { document.body.textContent = error.message; }
      </script></body>` });
  });

  const query = page.getByRole("searchbox", { name: "책갈피 검색" });
  const work = page.getByRole("combobox", { name: "책갈피 작품" });
  const reset = page.getByRole("button", { name: "필터 초기화" });
  const visible = page.locator(".recent > li:visible");
  const status = page.locator("p[role=status]");

  await page.goto("http://marks.test/");
  await status.waitFor();
  assert.equal(await status.textContent(), "책갈피 2개 중 2개 표시");
  assert.ok(await reset.isDisabled());
  await work.selectOption("plato-crito");
  await query.fill("변론");
  assert.equal(await visible.count(), 0);
  await reset.click();
  assert.equal(await visible.count(), 2);
  assert.equal(await query.inputValue(), "");
  assert.equal(await work.inputValue(), "");
  assert.ok(await query.evaluate(el => document.activeElement === el));
  assert.ok(await reset.isDisabled());
  await page.getByRole("link", { name: "크리톤 43a" }).waitFor();

  // 작품 목록 서버가 실패해도 원래 책갈피와 링크를 유지하고 검색·수정·삭제가 가능하다.
  await page.goto("http://marks.test/?catalogFail");
  await status.waitFor();
  await page.getByText(/작품 제목을 불러오지 못해/).waitFor();
  assert.equal(await visible.count(), 2);
  const link = page.getByRole("link", { name: "plato-crito 43a" });
  assert.equal(await link.getAttribute("href"), "#/w/plato-crito/at/43a%231");
  assert.equal(await work.locator('option[value="plato-crito"]').textContent(), "plato-crito");
  await query.fill("PLATO-CRITO 43a#1 정의");
  assert.equal(await visible.count(), 1);
  await visible.getByRole("textbox").fill("새 연구 메모");
  await visible.getByRole("button", { name: "메모 저장" }).click();
  await page.getByText("조건에 맞는 책갈피가 없습니다.").waitFor();
  await reset.click();
  await query.fill("새 연구");
  assert.equal(await visible.count(), 1);
  await page.reload();
  await status.waitFor();
  await query.fill("새 연구");
  assert.equal(await visible.getByRole("textbox").inputValue(), "새 연구 메모");
  await visible.getByRole("button", { name: "빼기" }).click();
  await page.getByText("책갈피 1개 중 0개 표시").waitFor();
  await reset.click();
  assert.equal(await visible.count(), 1);
  assert.equal(await visible.getByRole("link").getAttribute("href"), "#/w/plato-apologia-socratis/at/17a%232");

  // 책갈피 자체의 조회 실패를 빈 목록으로 감추지 않는다.
  await page.goto("http://marks.test/?marksFail");
  await page.getByText("bookmarks unavailable", { exact: true }).waitFor();
  assert.equal(await query.count(), 0);
  await page.goto("http://marks.test/?loggedOut&marksFail");
  await page.getByText("로그인하면 책갈피를 쓸 수 있습니다.").waitFor();
  assert.equal(await query.count(), 0);
  assert.deepEqual(errors, []);
  console.log("MARKS BROWSER TEST PASSED");
} finally {
  await browser.close();
}
