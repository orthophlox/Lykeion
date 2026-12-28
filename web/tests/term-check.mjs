import assert from "node:assert/strict";
import { createTermCheck, misused, termIssues, variants } from "../src/check-results.js";

const terms = [
  { lang: "grc", term: "Ἀχιλλεύς", korean: "아킬레우스", avoid: "아킬, 아킬, 아킬레우스" },
  { lang: "grc", term: "Ἕκτωρ", korean: "헥토르", avoid: "헥토" },
];
const works = [
  { slug: "plato-crito", lang: "grc", title: "Crito", title_ko: "크리톤", author: "Plato", author_ko: "플라톤" },
  { slug: "plato-apologia-socratis", lang: "grc", title: "Apology", title_ko: "변명", author: "Plato", author_ko: "플라톤" },
];
const row = (id, ref, body) => ({ id, ref, seq: id, text: "원문", rev: body === null ? null : { body } });
const a = [row(1, "24b#2", "아킬과 헥토를 언급합니다."), row(2, "25a#1", "아킬레우스와 헥토르"), row(3, "25b#1", null)];
const b = [row(4, "17a#1", "아킬을 언급하는 다른 작품")];
const deferred = () => {
  let resolve, reject;
  const promise = new Promise((done, fail) => { resolve = done; reject = fail; });
  return { promise, resolve, reject };
};

assert.deepEqual(variants(terms[0]), ["아킬"]);
assert.deepEqual(misused("아킬레우스와 아킬", terms[0]), ["아킬"]);
assert.deepEqual(misused("아킬레우스", terms[0]), []);
assert.deepEqual(termIssues(a, terms), [{ row: a[0], issues: [
  { term: terms[0], bad: ["아킬"] }, { term: terms[1], bad: ["헥토"] },
] }]);
console.log("PASS: unique lines group multiple term issues without matching correct spellings");

for (const oldFails of [false, true]) {
  const old = deferred(), latest = deferred(), states = [];
  const run = createTermCheck(slug => slug === works[0].slug ? old.promise : latest.promise, state => states.push(state));
  const first = run(works[0], terms);
  const second = run(works[1], terms);
  latest.resolve({ rows: b });
  await second;
  const painted = states.slice();
  if (oldFails) old.reject(Error("stale failure"));
  else old.resolve({ rows: a });
  await first;
  assert.deepEqual(states, painted);
  assert.equal(states.at(-1).work.slug, works[1].slug);
  assert.equal(states.at(-1).status, "ready");
  assert.equal(states.at(-1).found[0].row, b[0]);
}
console.log("PASS: late success and failure cannot overwrite the latest work");

{
  let fail = true, requests = 0;
  const states = [];
  const run = createTermCheck(async () => { requests++; if (fail) throw Error("read failed"); return { rows: a }; }, state => states.push(state));
  await run(works[0], terms);
  assert.equal(states.at(-1).status, "failed");
  fail = false;
  await run(works[0], terms);
  assert.equal(states.at(-1).status, "ready");
  assert.equal(states.at(-1).found.length, 1);
  assert.equal(requests, 2);
  await run({ slug: "latin", lang: "lat" }, terms);
  assert.equal(requests, 2);
  assert.equal(states.at(-1).wanted.length, 0);
  assert.deepEqual(states.at(-1).found, []);
}
console.log("PASS: current failure can be retried; works without applicable terms need no row request");

export async function termCheckSmoke(browser, base, reviewer) {
  const { page, calls } = await reviewer(browser, base, "light", {
    accountStatus: { role: "reviewer", admin: false, blocked: false, perms: ["review", "glossary"], name: "용어 시험" },
  });
  const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
  const fulfill = (route, payload, status = 200) => route.fulfill({ status, contentType: "application/json", headers, body: JSON.stringify(payload) });
  let glossaryFailed = true, failB = false, holdB = false;
  let release;
  await page.route(url => url.hostname === "sb.test" && url.pathname.endsWith("/work_info"), route => fulfill(route, []));
  await page.route(url => url.hostname === "sb.test" && url.pathname.endsWith("/works"), route => {
    const slug = new URL(route.request().url()).searchParams.get("slug")?.replace(/^eq\./, "");
    return fulfill(route, slug ? works.find(w => w.slug === slug) : works);
  });
  await page.route(url => url.hostname === "sb.test" && url.pathname.endsWith("/glossary"), route =>
    glossaryFailed ? fulfill(route, { message: "glossary failed" }, 500) : fulfill(route, terms));
  await page.route(url => url.hostname === "sb.test" && url.pathname.endsWith("/passages"), async route => {
    const slug = new URL(route.request().url()).searchParams.get("work_slug")?.replace(/^eq\./, "");
    if (slug === works[1].slug) {
      if (holdB) await release.promise;
      if (failB) return fulfill(route, { message: "work failed" }, 500);
      return fulfill(route, b);
    }
    return fulfill(route, a);
  });
  try {
    await page.setViewportSize({ width: 360, height: 700 });
    await page.goto(`${base}#/check`);
    await page.waitForFunction(() => document.querySelector("#user-name")?.textContent === "용어 시험 님");
    const retry = page.getByRole("button", { name: "다시 점검" });
    const pick = page.getByLabel("점검할 작품");
    const results = page.locator(".term-check-results");
    await page.getByText("표기집 또는 작품 목록을 불러오지 못했습니다. 다시 점검해 주세요.").waitFor();
    assert.ok(await pick.isDisabled());
    glossaryFailed = false;
    await retry.click();
    await page.getByText("크리톤 · 피할 표기가 들어 있는 줄 1곳 · 표기 문제 2건").waitFor();
    assert.equal(await results.locator("li").count(), 1);
    assert.equal(await results.locator(".notes").count(), 2);
    assert.equal(await results.getByRole("link").getAttribute("href"), "#/w/plato-crito/at/24b%232");

    // 이전 작품의 응답이 대기 중일 때에도 현재 작품을 자유롭게 바꿀 수 있다.
    release = deferred(); holdB = true;
    const request = page.waitForRequest(r => r.url().includes("/passages") && new URL(r.url()).searchParams.get("work_slug") === "eq." + works[1].slug);
    await pick.selectOption(works[1].slug);
    await request;
    await page.getByText("변명 · 용어 점검 중입니다.").waitFor();
    assert.equal(await results.locator("li").count(), 0);
    assert.ok(await pick.isEnabled());
    await pick.selectOption(works[0].slug);
    await page.getByText("크리톤 · 피할 표기가 들어 있는 줄 1곳 · 표기 문제 2건").waitFor();
    const response = page.waitForResponse(r => r.url().includes("/passages") && new URL(r.url()).searchParams.get("work_slug") === "eq." + works[1].slug);
    holdB = false; release.resolve();
    await response;
    await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
    assert.equal(await results.getByText("아킬을 언급하는 다른 작품").count(), 0);
    assert.equal(await results.locator("li").count(), 1);

    failB = true;
    await pick.selectOption(works[1].slug);
    await page.getByText("변명 · 점검할 본문을 불러오지 못했습니다. 다시 점검해 주세요.").waitFor();
    assert.equal(await results.locator("li").count(), 0);
    failB = false;
    await retry.click();
    await page.getByText("변명 · 피할 표기가 들어 있는 줄 1곳 · 표기 문제 1건").waitFor();
    await results.getByText("아킬을 언급하는 다른 작품").waitFor();
    assert.equal(await pick.inputValue(), works[1].slug);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    assert.ok(!calls.some(([name]) => /^(save_translation|save_glossary|delete_glossary)$/.test(name)));
    assert.deepEqual(page.errors, []);
  } finally {
    if (holdB) release?.resolve();
    await page.close();
  }
}
