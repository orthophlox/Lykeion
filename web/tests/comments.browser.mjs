import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";

const modules = Object.fromEntries(await Promise.all(
  ["comments.js", "comment-loader.js", "dom.js", "diff.js", "messages.js", "state.js"].map(async name =>
    [name, await readFile(new URL("../src/" + name, import.meta.url), "utf8")])
));
modules["data.js"] = `
export const db = {};
window.reads = [];
window.writes = [];
export const listComments = () => new Promise((resolve, reject) => window.reads.push({ resolve, reject }));
export const addComment = (...args) => new Promise(resolve => window.writes.push({ args, resolve }));
export const adoptProposal = async () => {};
export const resolveTalk = async () => {};
export const hideComment = async () => {};
`;

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 360, height: 700 } });
  const errors = [], dialogs = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("dialog", async dialog => { dialogs.push(dialog.message()); await dialog.dismiss(); });
  await page.route("http://comments.test/**", async route => {
    const path = new URL(route.request().url()).pathname.slice(1);
    if (Object.hasOwn(modules, path)) return route.fulfill({ contentType: "text/javascript", body: modules[path] });
    return route.fulfill({ contentType: "text/html", body: `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width">
      <article></article><script type="module">
      import { talkButton } from "./comments.js";
      import { state } from "./state.js";
      state.user = { id: "user-1" };
      state.perms = ["comment"];
      const article = document.querySelector("article");
      article.append(talkButton({ id: 101, talk: [{ count: 3 }] }, article));
      </script>` });
  });

  const button = page.getByRole("button", { name: /주석·토론/ });
  const panel = page.locator(".comments");
  const loading = page.getByText("주석·토론을 불러오는 중입니다.", { exact: true });
  const comment = (id, body) => ({ id, kind: "talk", body, author_id: "other", author_name: "연구자", created_at: "2026-01-01T00:00:00Z" });
  const resolveRead = async (index, rows) => {
    await page.waitForFunction(i => window.reads.length > i, index);
    await page.evaluate(({ index, rows }) => window.reads[index].resolve(rows), { index, rows });
  };
  const rejectRead = async index => {
    await page.waitForFunction(i => window.reads.length > i, index);
    await page.evaluate(i => window.reads[i].reject(Error("mock read failed")), index);
  };
  const settle = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));

  await page.goto("http://comments.test/");
  await button.click();
  await loading.waitFor();
  assert.equal(await button.getAttribute("aria-expanded"), "true");
  assert.equal(await panel.getAttribute("aria-busy"), "true");
  await button.click();
  assert.equal(await panel.count(), 0);
  assert.equal(await button.getAttribute("aria-expanded"), "false");

  await button.click();
  await loading.waitFor();
  await resolveRead(1, [comment(2, "새 요청의 댓글")]);
  await page.getByText("새 요청의 댓글").waitFor();
  assert.equal(await panel.getAttribute("aria-busy"), "false");
  assert.equal(await button.textContent(), "주석·토론 1");
  await resolveRead(0, [comment(3, "이전 요청"), comment(4, "이전 요청 두 번째")]);
  await settle();
  assert.equal(await page.getByText("이전 요청", { exact: true }).count(), 0);
  assert.equal(await page.getByText("새 요청의 댓글").count(), 1);
  assert.equal(await button.textContent(), "주석·토론 1");

  // 닫힌 패널의 요청 실패는 팝업이나 새로운 패널을 만들지 않는다.
  await button.click();
  await button.click();
  await loading.waitFor();
  await button.click();
  await rejectRead(2);
  await settle();
  assert.equal(await panel.count(), 0);
  assert.deepEqual(dialogs, []);

  // 활성 패널만 실패 상태를 표시하고, 다시 시도하면 빈 목록과 작성 폼이 돌아온다.
  await button.click();
  await rejectRead(3);
  await panel.getByRole("alert").waitFor();
  assert.match(await panel.getByRole("alert").textContent(), /주석·토론을 불러오지 못했습니다/);
  assert.equal(await panel.getAttribute("aria-busy"), "false");
  await panel.getByRole("button", { name: "다시 불러오기" }).click();
  await loading.waitFor();
  await resolveRead(4, []);
  await page.getByText("아직 주석이나 댓글이 없습니다.").waitFor();
  assert.equal(await button.textContent(), "주석·토론");
  assert.equal(await panel.getAttribute("aria-busy"), "false");

  // 쓰기가 완료되기 전에 패널을 닫아도 닫힌 화면에 다시 읽기 요청을 보내지 않는다.
  await panel.getByRole("textbox", { name: "내용" }).fill("새 댓글");
  await panel.getByRole("button", { name: "남기기" }).click();
  await page.waitForFunction(() => window.writes.length === 1);
  await button.click();
  await page.evaluate(() => window.writes[0].resolve());
  await settle();
  assert.equal(await panel.count(), 0);
  assert.equal(await page.evaluate(() => window.reads.length), 5);
  assert.deepEqual(await page.evaluate(() => window.writes[0].args), [101, "새 댓글", "talk", ""]);
  assert.deepEqual(errors, []);
  assert.deepEqual(dialogs, []);
  console.log("COMMENTS BROWSER TEST PASSED");
} finally {
  await browser.close();
}
