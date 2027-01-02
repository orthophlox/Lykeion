import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";

const modules = Object.fromEntries(await Promise.all(
  ["marks.js", "bookshelf.js", "journal.js", "marks-list.js", "reading-position.js", "dom.js", "state.js", "messages.js"].map(async (name) =>
    [name, await readFile(new URL("../src/" + name, import.meta.url), "utf8")])
));
modules["reader-navigation.js"] = "export const activeReference = () => null;";
modules["data.js"] = `
export const db = {
  from(table) {
    if (table !== "reading_places") throw Error("wrong table");
    return {
      select() { return this; },
      eq(column, user) { this.user = user; return this; },
      abortSignal() { return this; },
      async maybeSingle() { return window.loadReadingPlace(this.user); }
    };
  },
  rpc(name, args) {
    if (name === "sync_shelf") return { abortSignal: () => window.shelfServer(args) };
    window.readingWrites.push({ name, args });
    return { error: null };
  }
};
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
  const shelf = {};
  const attach = async device => {
    await device.exposeFunction("shelfServer", ({ p_user, p_seed, p_slug, p_status, p_base }) => {
      assert.equal(p_user, "test-user");
      for (const [id, status] of Object.entries(p_seed ?? {})) shelf[id] ??= { status, version: 1 };
      if (p_slug) {
        if ((shelf[p_slug]?.version ?? 0) !== p_base) return { error: { message: "shelf_conflict" } };
        shelf[p_slug] = { status: p_status, version: p_base + 1 };
      }
      return { data: structuredClone(shelf) };
    });
    await device.route("http://marks.test/**", serve);
  };
  const serve = async (route) => {
    const path = new URL(route.request().url()).pathname.slice(1);
    if (Object.hasOwn(modules, path)) return route.fulfill({ contentType: "text/javascript", body: modules[path] });
    if (path.endsWith(".js")) return route.fulfill({ status: 404, contentType: "text/plain", body: `Missing fixture module: ${path}` });
    return route.fulfill({ contentType: "text/html", body: `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width">
      <body><script type="module">
      import { marksView, readPlace, recentReading } from "./marks.js";
      import { state } from "./state.js";
      window.readPlace = readPlace;
      window.recentReading = recentReading;
      window.setReader = id => { state.user = id ? {id} : null; };
      window.readingWrites = [];
      if (!location.search.includes("loggedOut")) state.user = { id: "test-user" };
      try { document.body.append(...(await marksView()).flat().filter(Boolean)); }
      catch (error) { document.body.textContent = error.message; }
      </script></body>` });
  };
  await attach(page);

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

  // 최신 위치를 선택하며 게스트 기록과 다른 계정의 위치를 가져오지 않는다.
  const reading = await page.evaluate(async () => {
    const guest = { slug: "guest-work", ref: "1" };
    const saved = { slug: "plato-crito", ref: "43a#1", at: "2025-01-01T00:00:00.000Z" };
    localStorage.setItem("lyceum.place", JSON.stringify(guest));
    localStorage.setItem("lyceum.place.test-user", JSON.stringify(saved));
    window.loadReadingPlace = (user) => ({ data: user === "test-user" ? {
      read_at: "2024-01-01T00:00:00.000Z", passage: { work_slug: "older-work", ref: "5" }
    } : null });
    const olderServer = await window.readPlace();
    window.loadReadingPlace = () => ({ data: {
      read_at: "2025-02-01T00:00:00.000Z", passage: { work_slug: "plato-crito", ref: "44a#1" }
    } });
    const newerServer = await window.readPlace();
    window.loadReadingPlace = () => { throw Error("offline"); };
    const offline = await window.readPlace();
    let finish;
    window.loadReadingPlace = () => new Promise(resolve => { finish = resolve; });
    const request = window.readPlace();
    window.setReader("other-account");
    finish({ data: { read_at: "2025-03-01T00:00:00.000Z", passage: { work_slug: "other-work", ref: "4" } } });
    const stale = await request;
    window.loadReadingPlace = () => ({ data: null });
    const otherAccount = await window.readPlace();
    window.setReader(null);
    const signedOut = await window.readPlace();
    window.setReader("test-user");
    return { olderServer, newerServer, offline, stale, otherAccount, signedOut, writes: window.readingWrites };
  });
  assert.equal(reading.olderServer.ref, "43a#1");
  assert.equal(reading.newerServer.ref, "44a#1");
  assert.deepEqual(reading.offline, reading.newerServer);
  assert.equal(reading.stale, null);
  assert.equal(reading.otherAccount, null);
  assert.deepEqual(reading.signedOut, { slug: "guest-work", ref: "1" });
  assert.deepEqual(reading.writes.map(({ name, args }) => [name, args.p_user, args.p_ref]),
    [["save_reading_place", "test-user", "43a#1"]]);

  await page.evaluate(() => {
    const rows = document.createElement("section");
    rows.className = "rows";
    rows.dataset.slug = "plato-crito";
    const article = document.createElement("article");
    article.dataset.ref = "44b#2";
    article.style.minHeight = "1600px";
    rows.append(article);
    document.body.prepend(rows);
    window.scrollTo(0, 200);
  });
  await page.waitForFunction(() => window.readingWrites.some(({ args }) =>
    args.p_user === "test-user" && args.p_work === "plato-crito" && args.p_ref === "44b#2"));
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("lyceum.place.test-user")).ref), "44b#2");
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("lyceum.place")).ref), "1");

  await page.evaluate(() => {
    const works = [{ slug: "plato-crito", title_ko: "크리톤" }];
    window.setReader("other");
    if (window.recentReading(works)) throw Error("cross-account history");
    window.setReader(null);
    if (window.recentReading(works)) throw Error("guest history");
    window.setReader("test-user");
    document.body.prepend(window.recentReading(works));
  });
  await page.getByText("이 탭에서 읽은 작품 · 1편").click();
  assert.equal(await page.locator("details ol a").first().getAttribute("href"), "#/w/plato-crito/at/44b%232");
  await page.getByRole("button", { name: "이 탭의 읽기 목록 지우기" }).click();
  assert.equal(await page.evaluate(() => sessionStorage.getItem("exarchivo.recent.v1.test-user")), null);
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("lyceum.place.test-user")).ref), "44b#2");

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
  await page.getByText(/책갈피를 불러오지 못했습니다/).waitFor();
  assert.equal(await query.count(), 0);
  await page.evaluate(() => {
    localStorage.setItem("exarchivo.shelf.v1.test-user.plato-crito", "want");
    localStorage.setItem("lykeion.notes.v1.test-user", JSON.stringify([{ slug:"plato-crito", ref:"43a#1", title:"크리톤", note:"연구 기록" }]));
  });
  await page.goto("http://marks.test/");
  await page.getByText(/읽고 싶어요 1편/).waitFor();
  const second = await browser.newPage();
  await attach(second);
  await second.goto("http://marks.test/");
  await second.getByText(/읽고 싶어요 1편/).waitFor();
  await page.getByLabel("크리톤 독서 상태").selectOption("done");
  await page.getByText("계정에 저장했습니다.").waitFor();
  await second.getByLabel("크리톤 독서 상태").selectOption("reading");
  await second.getByText(/다른 기기에서 변경한 상태/).waitFor();
  assert.equal(await second.getByLabel("크리톤 독서 상태").inputValue(), "done");
  await page.reload();
  await page.getByText(/완독 1편/).waitFor();
  await page.getByText(/연구 메모 · 1개/).click();
  await page.getByText("연구 기록", {exact:true}).waitFor();
  await second.getByLabel("크리톤 독서 상태").selectOption("");
  await second.getByText("계정에 저장했습니다.").waitFor();
  await second.close();
  await page.getByRole("button", {name:"동기화",exact:true}).click();
  await page.getByText(/완독 0편/).waitFor();
  await page.goto("http://marks.test/?loggedOut&marksFail");
  await page.getByText(/완독 0편/).waitFor();
  await page.getByText(/연구 메모 · 0개/).waitFor();
  await page.getByText("로그인하면 책갈피를 쓸 수 있습니다.").waitFor();
  assert.equal(await query.count(), 0);
  assert.deepEqual(errors, []);
  console.log("MARKS BROWSER TEST PASSED");
} finally {
  await browser.close();
}
