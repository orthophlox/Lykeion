import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { changedFields, saveBulkChanges, snapshotBulkChanges } from "../src/bulk-save.js";

const make = (id, before, after) => ({
  passage: { id, ref: String(id), current_revision_id: id * 10, rev: { body: before, notes: `주석 ${id}` } },
  input: { value: after, defaultValue: before },
});

{
  const a = make(1, "기존 번역", ""), b = make(2, "그대로", "그대로"), c = make(3, "", "새 번역");
  const changes = snapshotBulkChanges([a, b, c], "수정 이유");
  assert.deepEqual(changes.map(change => change.passage.id), [1, 3], "지운 번역도 변경으로 감지");
  assert.deepEqual(changes[0].payload, { body: "", notes: "주석 1", comment: "수정 이유" });
  assert.equal(changes[1].base, 30);
  console.log("PASS: blank and changed inputs are captured");
}

{
  const field = make(1, "기존 번역", "저장 시작 번역");
  const changes = snapshotBulkChanges([field], "수정 이유");
  let resolve;
  const pending = saveBulkChanges(changes, (id, base, payload) => {
    assert.deepEqual([id, base, payload], [1, 10, { body: "저장 시작 번역", notes: "주석 1", comment: "수정 이유" }]);
    return new Promise(done => { resolve = done; });
  });
  field.input.value = "요청 이후 바뀐 번역";
  resolve(11);
  assert.deepEqual(await pending, { saved: 1, failed: [] });
  assert.equal(field.passage.rev.body, "저장 시작 번역");
  assert.equal(field.input.defaultValue, "저장 시작 번역");
  assert.equal(field.input.value, "요청 이후 바뀐 번역");
  assert.equal(changedFields([field]).length, 1);
  console.log("PASS: only the submitted snapshot becomes the saved version");
}

{
  const a = make(1, "이전 A", "새 A"), b = make(2, "이전 B", "새 B");
  const calls = [];
  const write = async (id, base, payload) => {
    calls.push([id, base, payload]);
    if (id === 2) throw Error("conflict");
    return 11;
  };
  const result = await saveBulkChanges(snapshotBulkChanges([a, b], "이유"), write);
  assert.equal(result.saved, 1);
  assert.equal(result.failed.length, 1);
  assert.equal(a.passage.current_revision_id, 11);
  assert.equal(b.passage.current_revision_id, 20);
  assert.equal(b.input.value, "새 B");
  const remaining = snapshotBulkChanges([a, b], "이유");
  assert.deepEqual(remaining.map(change => change.passage.id), [2]);
  assert.equal(remaining[0].base, 20);
  assert.deepEqual(calls.map(call => call.slice(0, 2)), [[1, 10], [2, 20]]);
  console.log("PASS: partial failure preserves changes and the failed revision base");
}

const modules = Object.fromEntries(await Promise.all(
  ["bulk.js", "bulk-save.js", "dom.js", "drafts.js", "messages.js", "state.js"].map(async name =>
    [name, await readFile(new URL("../src/" + name, import.meta.url), "utf8")])
));
modules["data.js"] = `
window.saves = [];
export const save = (...args) => new Promise((resolve, reject) => window.saves.push({ args, resolve, reject }));
`;

export async function bulkEditorSmoke(browser) {
  const page = await browser.newPage({ viewport: { width: 360, height: 700 } });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("dialog", dialog => dialog.dismiss());
  await page.route("http://bulk.test/**", async route => {
    const path = new URL(route.request().url()).pathname.slice(1);
    if (Object.hasOwn(modules, path)) return route.fulfill({ contentType: "text/javascript", body: modules[path] });
    return route.fulfill({ contentType: "text/html", body: `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width">
      <body><div id="lines">본문</div><script type="module">
      import { bulkEditor } from "./bulk.js";
      import { state } from "./state.js";
      state.user = { id: "test-user" };
      window.renders = 0;
      state.render = () => { window.renders++; };
      window.dirty = () => state.dirty;
      const rows = [1, 2].map(id => ({ id, ref: String(id), text: "원문 " + id, current_revision_id: id * 10,
        rev: { body: "이전 " + id, notes: "주석 " + id } }));
      bulkEditor(document.querySelector("#lines"), rows, { lang: "grc", slug: "test-work" });
      </script></body>` });
  });

  try {
    await page.goto("http://bulk.test/");
    const form = page.locator("form.bulk");
    const one = form.getByRole("textbox", { name: "1 번역" });
    const two = form.getByRole("textbox", { name: "2 번역" });
    const reason = form.getByRole("textbox", { name: "수정 이유" });
    const submit = form.getByRole("button", { name: "바뀐 줄 저장" });
    const close = form.getByRole("button", { name: "닫기" });
    const start = form.getByRole("combobox", { name: "시작 줄" });
    const count = form.getByRole("combobox", { name: "줄 수" });
    const status = form.getByRole("status");

    await one.fill("");
    await two.fill("새 번역 2");
    await submit.click();
    await form.getByText("비어 있는 번역을 저장할 수 없습니다. 입력을 확인해 주세요.").waitFor();
    assert.equal(await page.evaluate(() => window.saves.length), 0);
    // 빈 값도 변경이므로 범위를 바꾸려 할 때 버리기 확인이 뜨고 편집을 유지한다.
    await start.selectOption("1");
    assert.equal(await start.inputValue(), "0");
    assert.equal(await one.inputValue(), "");
    assert.equal(await two.inputValue(), "새 번역 2");

    await one.fill("새 번역 1");
    await reason.fill("공통 수정 이유");
    await submit.click();
    await status.filter({ hasText: "저장 중 1/2줄" }).waitFor();
    for (const control of [one, two, start, count, reason, submit, close]) assert.ok(await control.isDisabled());
    assert.equal(await form.getAttribute("aria-busy"), "true");
    // submit 버튼이 비활성화되어도 requestSubmit으로 다시 저장할 수 없게 한다.
    await form.evaluate(el => { el.requestSubmit(); el.requestSubmit(); });
    assert.equal(await page.evaluate(() => window.saves.length), 1);

    await page.evaluate(() => window.saves[0].resolve(11));
    await page.waitForFunction(() => window.saves.length === 2);
    await page.evaluate(() => window.saves[1].reject(Error("conflict")));
    await status.filter({ hasText: "2줄 중 1줄 저장 · 1줄 실패" }).waitFor();
    assert.equal(await form.getAttribute("aria-busy"), "false");
    assert.equal(await one.inputValue(), "새 번역 1");
    assert.equal(await two.inputValue(), "새 번역 2");
    assert.equal(await one.evaluate(el => el.defaultValue), "새 번역 1");
    assert.equal(await two.evaluate(el => el.defaultValue), "이전 2");
    const kept = await page.evaluate(() => JSON.parse(localStorage.getItem("lyceum.bulk-draft.test-user.test-work.1")));
    assert.deepEqual(kept.rows, [{ ref: "2", base: 20, body: "새 번역 2" }]);
    assert.deepEqual(await page.evaluate(() => window.saves[0].args), [
      1, 10, { body: "새 번역 1", notes: "주석 1", comment: "공통 수정 이유" },
    ]);
    assert.ok(await submit.isEnabled());
    await form.getByRole("button", { name: "실패한 줄 다시 저장" }).click();
    await page.waitForFunction(() => window.saves.length === 3);
    assert.deepEqual(await page.evaluate(() => window.saves[2].args), [
      2, 20, { body: "새 번역 2", notes: "주석 2", comment: "공통 수정 이유" },
    ]);
    await page.evaluate(() => window.saves[2].resolve(21));
    await form.waitFor({ state: "detached" });
    assert.equal(await page.evaluate(() => localStorage.getItem("lyceum.bulk-draft.test-user.test-work.1")), null);
    assert.ok(await page.locator("#lines").isVisible());
    assert.deepEqual(await page.evaluate(() => [window.dirty(), window.renders]), [0, 1]);
    assert.deepEqual(errors, []);
    console.log("BULK EDITOR BROWSER TEST PASSED");
  } finally {
    await page.close();
  }
}
