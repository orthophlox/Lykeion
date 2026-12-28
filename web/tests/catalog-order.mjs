import assert from "node:assert/strict";
import { createCatalogOrderSaver, movedOrder } from "../src/catalog-order.js";

const deferred = () => {
  let resolve, reject;
  const promise = new Promise((done, fail) => { resolve = done; reject = fail; });
  return { promise, resolve, reject };
};
{
  const list = ["a", "b", "c"];
  assert.deepEqual(movedOrder(list, "b", -1), ["b", "a", "c"]);
  assert.deepEqual(movedOrder(list, "a", 1), ["b", "a", "c"]);
  for (const [item, step] of [["a", -1], ["c", 1], ["missing", 1], ["b", 0]]) {
    assert.equal(movedOrder(list, item, step), null);
  }
  assert.deepEqual(list, ["a", "b", "c"]);
  console.log("PASS: valid adjacent moves preserve the original list and reject boundary moves");
}
{
  const list = ["a", "b"], other = ["x", "y"], snapshots = [], busy = [], paints = [];
  const gate = deferred();
  const saver = createCatalogOrderSaver(value => busy.push(value));
  const persist = order => { snapshots.push(order); return gate.promise; };
  const pending = saver.move({ list, item: "a", step: 1, persist, paint: order => paints.push([...order]) });
  assert.equal(saver.busy, true);
  assert.deepEqual(list, ["b", "a"]);
  assert.deepEqual(await saver.move({ list, item: "a", step: -1, persist, paint: () => {} }), { status: "busy" });
  assert.deepEqual(await saver.move({ list: other, item: "x", step: 1, persist, paint: () => {} }), { status: "busy" });
  assert.deepEqual(snapshots, [["b", "a"]]);
  assert.notEqual(snapshots[0], list);
  gate.resolve();
  assert.deepEqual(await pending, { status: "saved" });
  assert.deepEqual(busy, [true, false]);
  assert.deepEqual(paints, [["b", "a"]]);
  assert.deepEqual(other, ["x", "y"]);
  assert.equal(saver.busy, false);
  console.log("PASS: a pending catalogue order blocks competing moves and sends an immutable-by-list snapshot");
}
{
  const list = ["a", "b", "c"], paints = [], busy = [];
  const saver = createCatalogOrderSaver(value => busy.push(value));
  const paint = order => paints.push([...order]);
  const result = await saver.move({ list, item: "b", step: 1, persist: async () => { throw Error("unavailable"); }, paint });
  assert.equal(result.status, "failed");
  assert.deepEqual(list, ["a", "b", "c"]);
  assert.deepEqual(paints, [["a", "c", "b"], ["a", "b", "c"]]);
  assert.deepEqual(busy, [true, false]);
  assert.equal(saver.busy, false);
  assert.deepEqual(await saver.move({ list, item: "b", step: 1, persist: async () => {}, paint }), { status: "saved" });
  assert.deepEqual(list, ["a", "c", "b"]);
  console.log("PASS: order failure restores the last confirmed order and allows retry");
}
{
  const list = ["a", "b"], saver = createCatalogOrderSaver(() => {});
  assert.deepEqual(await saver.move({ list, item: "a", step: 1, persist: null, paint: () => {} }), { status: "preview" });
  assert.deepEqual(list, ["b", "a"]);
  assert.deepEqual(await saver.move({ list, item: "a", step: 1, persist: null, paint: () => {} }), { status: "unchanged" });
  console.log("PASS: read-only preview reorders locally without requiring a write");
}

export async function catalogOrderSmoke(browser, base, reviewer) {
  const { page } = await reviewer(browser, base, "light", {
    accountStatus: { role: "reviewer", admin: true, blocked: false, perms: [], name: "정리 시험" },
  });
  const works = [
    { slug: "a-first", author: "A", author_ko: "가 저자", title: "Alpha", title_ko: "첫 작품", lang: "grc" },
    { slug: "a-second", author: "A", author_ko: "가 저자", title: "Beta", title_ko: "둘째 작품", lang: "grc" },
    { slug: "b-first", author: "B", author_ko: "나 저자", title: "Gamma", title_ko: "다른 작품", lang: "lat" },
  ];
  const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
  const fulfill = (route, payload, status = 200) => route.fulfill({ status, contentType: "application/json", headers, body: JSON.stringify(payload) });
  await page.route(url => url.hostname === "sb.test" && url.pathname.endsWith("/works"), route => fulfill(route, works));
  await page.route(url => url.hostname === "sb.test" && /\/(work_info|author_info)$/.test(url.pathname), route => fulfill(route, []));
  const workWrites = [], authorWrites = [];
  let hold = true, fail = true;
  const gate = deferred();
  await page.route(url => url.hostname === "sb.test" && url.pathname.endsWith("/rpc/set_work_order"), async route => {
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    workWrites.push(route.request().postDataJSON());
    if (hold) await gate.promise;
    return fail ? fulfill(route, { message: "order unavailable" }, 500) : fulfill(route, null);
  });
  await page.route(url => url.hostname === "sb.test" && url.pathname.endsWith("/rpc/set_author_order"), route => {
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    authorWrites.push(route.request().postDataJSON());
    return fulfill(route, null);
  });
  try {
    await page.setViewportSize({ width: 360, height: 700 });
    await page.goto(`${base}#/catalog`);
    await page.waitForFunction(() => document.querySelector("#user-name")?.textContent === "정리 시험 님");
    const authorNames = page.locator(".catalog-author summary strong");
    await page.getByText("가 저자", { exact: true }).waitFor();
    await page.locator(".catalog-author summary").filter({ hasText: "가 저자" }).click();
    const shelf = page.locator(".catalog-author").filter({ has: page.locator("summary").filter({ hasText: "가 저자" }) }).locator(".shelf");
    const titles = () => shelf.locator("li input[aria-label$='한국어 제목']").evaluateAll(inputs => inputs.map(i => i.getAttribute("aria-label")));
    const firstTitle = page.getByRole("textbox", { name: "Alpha 한국어 제목" });
    const firstTags = page.getByRole("textbox", { name: "첫 작품 태그" });
    const moveDown = page.getByRole("button", { name: "첫 작품 아래로" });
    const moveUp = page.getByRole("button", { name: "첫 작품 위로" });
    const authorDown = page.getByRole("button", { name: "가 저자 아래로" });
    assert.ok(await moveUp.isDisabled());
    await firstTitle.fill("아직 저장하지 않은 제목");
    await firstTags.fill("윤리학, 고전");
    const request = page.waitForRequest(r => r.method() === "POST" && r.url().endsWith("/rpc/set_work_order"));
    await moveDown.click();
    await request;
    await page.getByText("첫 작품의 순서를 저장하는 중입니다.").waitFor();
    assert.deepEqual(await titles(), ["Beta 한국어 제목", "Alpha 한국어 제목"]);
    assert.ok(await moveUp.isDisabled());
    assert.ok(await moveDown.isDisabled());
    assert.ok(await authorDown.isDisabled());
    await moveUp.evaluate(el => el.dispatchEvent(new MouseEvent("click")));
    assert.equal(workWrites.length, 1);
    assert.deepEqual(workWrites[0], { p_works: ["a-second", "a-first"] });
    assert.equal(authorWrites.length, 0);
    hold = false; gate.resolve();
    await page.getByText(/첫 작품의 순서를 저장하지 못했습니다/).waitFor();
    assert.deepEqual(await titles(), ["Alpha 한국어 제목", "Beta 한국어 제목"]);
    assert.equal(await firstTitle.inputValue(), "아직 저장하지 않은 제목");
    assert.equal(await firstTags.inputValue(), "윤리학, 고전");
    assert.ok(await moveDown.isEnabled());
    assert.ok(await moveUp.isDisabled());

    fail = false;
    await moveDown.click();
    await page.getByText("첫 작품의 순서를 저장했습니다.").waitFor();
    assert.deepEqual(await titles(), ["Beta 한국어 제목", "Alpha 한국어 제목"]);
    assert.deepEqual(workWrites[1], { p_works: ["a-second", "a-first"] });
    assert.ok(await moveUp.isEnabled());
    assert.ok(await moveDown.isDisabled());
    assert.equal(await firstTitle.inputValue(), "아직 저장하지 않은 제목");

    await authorDown.click();
    await page.getByText("가 저자의 순서를 저장했습니다.").waitFor();
    assert.deepEqual(await authorNames.allTextContents(), ["나 저자", "가 저자"]);
    assert.deepEqual(authorWrites, [{ p_authors: ["B", "A"] }]);
    assert.equal(await firstTitle.inputValue(), "아직 저장하지 않은 제목");
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    assert.deepEqual(page.errors, []);
  } finally {
    gate.resolve();
    await page.close();
  }
}
