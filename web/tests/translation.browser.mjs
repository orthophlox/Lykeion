import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";

const modules = Object.fromEntries(await Promise.all(
  ["translation.js", "drafts.js", "dom.js", "state.js", "messages.js", "diff.js"].map(async name =>
    [name, await readFile(new URL("../src/" + name, import.meta.url), "utf8")])
));
modules["auth.js"] = "export const login = () => {};";
modules["admin.js"] = "export const rollbackButton = () => null;";
modules["data.js"] = `
  export const db = {};
  window.saves = [];
  export const save = (...args) => new Promise((resolve, reject) => window.saves.push({ args, resolve, reject }));
  export const history = async () => [];
  export const hideRevision = async () => {};
  export const setReviewed = async () => {};
  export const currentTranslation = async () => ({ id: 14, body: "다른 사람이 저장한 번역" });
`;
const html = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<body><main></main><script type="module">
  import { translationView } from "./translation.js";
  import { state } from "./state.js";
  import { readDraft, writeDraft } from "./drafts.js";
  state.user = { id: "editor-a" };
  state.perms = ["edit"];
  window.refreshes = 0;
  window.failRefresh = false;
  window.account = id => { state.user = { id }; };
  window.dirty = () => state.dirty;
  window.readDraft = id => readDraft(1, id);
  window.writeDraft = (id, draft) => writeDraft(1, draft, id);
  window.mount = () => {
    const passage = { id: 1, current_revision_id: 10, rev: { body: "기존 번역", notes: "기존 주석", author_name: "시험" } };
    document.querySelector("main").replaceChildren(translationView(passage, async () => {
      window.refreshes++;
      if (window.failRefresh) throw Error("refresh error");
      document.querySelector("main").replaceChildren();
    }));
    state.dirty = 0;
  };
  window.detach = () => { document.querySelector("main").replaceChildren(); state.dirty = 2; };
  window.mount();
</script></body>`;

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 360, height: 700 } });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.route("http://translation.test/**", route => {
    const path = new URL(route.request().url()).pathname.slice(1);
    return Object.hasOwn(modules, path)
      ? route.fulfill({ contentType: "text/javascript", body: modules[path] })
      : route.fulfill({ contentType: "text/html", body: html });
  });
  await page.goto("http://translation.test/");
  const form = page.locator(".translation form");
  const body = form.getByRole("textbox", { name: "번역문" });
  const notes = form.getByRole("textbox", { name: "주석" });
  const reason = form.getByRole("textbox", { name: "수정 이유" });
  const submit = form.getByRole("button", { name: "저장", exact: true });
  const cancel = form.getByRole("button", { name: "취소" });
  const status = form.getByRole("status", { exact: true }).last();
  const edit = async () => {
    await page.getByRole("button", { name: "수정", exact: true }).click();
    await body.fill("새 번역");
    await notes.fill("새 주석");
    await reason.fill("수정 이유");
  };
  const sent = { body: "새 번역", notes: "새 주석", comment: "수정 이유" };
  await edit();
  await body.fill("   ");
  await submit.click();
  await status.filter({ hasText: "번역문이 비어 있습니다." }).waitFor();
  assert.equal(await page.evaluate(() => window.saves.length), 0);
  await body.fill(sent.body);
  await submit.click();
  await status.filter({ hasText: "저장 중" }).waitFor();
  for (const control of [body, notes, reason, submit, cancel]) assert.ok(await control.isDisabled());
  assert.equal(await form.getAttribute("aria-busy"), "true");
  await form.evaluate(el => { el.requestSubmit(); el.requestSubmit(); });
  assert.equal(await page.evaluate(() => window.saves.length), 1);
  assert.deepEqual(await page.evaluate(() => window.saves[0].args), [1, 10, sent]);
  await page.evaluate(() => window.saves[0].reject(Error("network error")));
  await status.filter({ hasText: "저장 실패" }).waitFor();
  for (const control of [body, notes, reason, submit, cancel]) assert.ok(await control.isEnabled());
  assert.equal(await body.inputValue(), sent.body);
  assert.equal(await notes.inputValue(), sent.notes);
  assert.equal(await reason.inputValue(), sent.comment);
  assert.deepEqual(await page.evaluate(() => window.readDraft("editor-a")), { ...sent, base: 10 });

  // 저장을 재시도한 뒤 계정 변경: 성공은 이전 계정의 임시 글만 제거한다.
  await form.getByRole("button", { name: "저장 다시 시도" }).click();
  await page.waitForFunction(() => window.saves.length === 2);
  const other = { body: "다른 사용자 임시 글", notes: "", comment: "", base: 10 };
  await page.evaluate(draft => { window.account("editor-b"); window.writeDraft("editor-b", draft); window.saves[1].resolve(11); }, other);
  await form.waitFor({ state: "detached" });
  assert.equal(await page.evaluate(() => window.readDraft("editor-a")), null);
  assert.deepEqual(await page.evaluate(() => window.readDraft("editor-b")), other);
  assert.deepEqual(await page.evaluate(() => [window.dirty(), window.refreshes]), [0, 1]);

  // 계정이 바뀐 후 남아 있는 이전 계정 폼으로 새 저장을 할 수 없다.
  await page.evaluate(() => { window.account("editor-a"); window.mount(); });
  await edit();
  await page.evaluate(() => window.account("editor-b"));
  await submit.click();
  await status.filter({ hasText: "로그인 계정 또는 편집 권한이 변경되었습니다." }).waitFor();
  assert.equal(await page.evaluate(() => window.saves.length), 2);
  await cancel.click();
  await form.waitFor({ state: "detached" });
  assert.deepEqual(await page.evaluate(() => window.readDraft("editor-a")), { ...sent, base: 10 });
  assert.deepEqual(await page.evaluate(() => window.readDraft("editor-b")), other);

  // 저장은 성공했지만 갱신 실패: 새로고침만 재시도하고 RPC를 반복하지 않는다.
  await page.evaluate(() => {
    window.account("editor-a");
    window.writeDraft("editor-a", null);
    window.failRefresh = true;
    window.mount();
  });
  await edit();
  await submit.click();
  await page.waitForFunction(() => window.saves.length === 3);
  await page.evaluate(() => window.saves[2].resolve(12));
  await status.filter({ hasText: "저장은 완료되었으나 화면 갱신 실패" }).waitFor();
  assert.ok(await submit.isDisabled());
  await form.evaluate(el => el.requestSubmit());
  assert.equal(await page.evaluate(() => window.saves.length), 3);
  await page.evaluate(() => { window.failRefresh = false; });
  await form.getByRole("button", { name: "화면 새로고침" }).click();
  await form.waitFor({ state: "detached" });

  // 다른 화면으로 이동한 뒤 도착한 응답은 새 화면의 편집 상태를 건드리지 않는다.
  await page.evaluate(() => window.mount());
  await edit();
  await submit.click();
  await page.waitForFunction(() => window.saves.length === 4);
  const refreshCount = await page.evaluate(() => window.refreshes);
  await page.evaluate(() => { window.detach(); window.saves[3].resolve(13); });
  await page.waitForFunction(() => window.readDraft("editor-a") === null);
  assert.deepEqual(await page.evaluate(() => [window.dirty(), window.refreshes]), [2, refreshCount]);
  assert.deepEqual(errors, []);
  console.log("TRANSLATION SAVE BROWSER TEST PASSED");
} finally {
  await browser.close();
}
