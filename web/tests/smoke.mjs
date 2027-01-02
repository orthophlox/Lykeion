import { wikiSmoke } from "./wiki.mjs";
// 화면 점검: 빌드한 사이트를 브라우저로 눌러 본다. `npm run smoke`
// 두 번 빌드한다: DB 없는 읽기 전용, 그리고 가짜 Supabase 응답을 붙인 검토자 화면.
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { build, preview } from "vite";
import { arrange, parseTags, tagCounts } from "../src/catalog.js";
import { bibliographySmoke, bibliographyRecoverySmoke } from "./bibliography.mjs";
import { catalogOrderSmoke } from "./catalog-order.mjs";
import { readingPositionSmoke } from "./reading-position.mjs";
import { reviewQueueSmoke } from "./review-queue.mjs";

// 작품 정리: 고친 이름과 순서가 먼저, 정하지 않은 것은 뒤에 원래 차례로.
const listed = arrange(
  [{ slug: "a", author: "A", author_ko: "가", title_ko: "하나" }, { slug: "b", author: "B", author_ko: "나", title_ko: "둘" },
    { slug: "c", author: "B", author_ko: "나", title_ko: "셋" }],
  [{ slug: "c", title_ko: "새 셋", tags: ["윤리"], position: 1 }], [{ author: "B", name_ko: "다", position: 1 }]);
assert.deepEqual(listed.map((w) => [w.slug, w.title_ko, w.author_ko]), [["c", "새 셋", "다"], ["b", "둘", "다"], ["a", "하나", "가"]]);
assert.deepEqual(tagCounts(listed), [["윤리", 1]]);
assert.deepEqual(parseTags(" 윤리, ,논리,윤리 "), ["윤리", "논리"]);

const root = fileURLToPath(new URL("..", import.meta.url));
const out = await mkdtemp(join(tmpdir(), "exarchivo-smoke-"));

async function serve(name, env) {
  process.env.VITE_SUPABASE_URL = env.url ?? "";
  process.env.VITE_SUPABASE_ANON_KEY = env.key ?? "";
  const options = { root, logLevel: "error", build: { outDir: join(out, name), emptyOutDir: true } };
  await build(options);
  const server = await preview({ ...options, preview: { port: 0 } });
  return { server, base: `http://localhost:${server.httpServer.address().port}/` };
}

// 글자색과 배경색의 명도 대비(WCAG). 본문은 4.5 이상이어야 읽힌다.
const contrast = (locator) => locator.evaluate((element) => {
  const rgb = (color) => color.match(/[\d.]+/g).map(Number);
  const light = (color) => {
    const [r, g, b] = rgb(color).slice(0, 3).map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  let under = element;
  while (under && (rgb(getComputedStyle(under).backgroundColor)[3] ?? 1) === 0) under = under.parentElement;
  const [a, b] = [light(getComputedStyle(element).color), light(under ? getComputedStyle(under).backgroundColor : "rgb(255,255,255)")];
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
});

async function open(browser, options = {}) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, ...options });
  page.errors = [];
  page.on("pageerror", (error) => page.errors.push(error.message));
  return page;
}

async function readOnly(browser, base) {
  const page = await open(browser);
  await page.goto(`${base}#/`);
  await page.getByText("원전을 함께 옮깁니다").waitFor();
  await page.locator(".discover blockquote").waitFor();
  await page.getByText("주제별 독서 가이드").click();
  await page.getByLabel("독서 주제").selectOption("1");
  await page.locator(".discover ol a").first().waitFor();
  await page.getByText("주제별 독서 가이드").click();

  await page.goto(`${base}#/dashboard`);
  await page.getByRole("heading", { name: "연구 현황" }).waitFor();
  await page.getByText("수록 작품").waitFor();
  await page.getByRole("heading", { name: "번역 진행", exact: true }).waitFor();
  assert.deepEqual(page.errors, []);

  await page.goto(`${base}#/w/plato-apologia-socratis`);
  await page.locator("article.line").first().waitFor();
  await page.getByRole("button", { name: "구간 인용·내보내기" }).click();
  const range = page.getByRole("dialog", { name: "구간 인용·내보내기" });
  await range.getByLabel("시작 번호").fill("17a");
  await range.getByLabel("끝 번호").fill("17a");
  const exported = page.waitForEvent("download");
  await range.getByRole("button", { name: "JSON" }).click();
  const rangeFile = await exported;
  const rangeData = JSON.parse(await readFile(await rangeFile.path(), "utf8"));
  assert.ok(rangeData.passages.length > 1);
  assert.ok(rangeData.passages.every((row) => row.ref.startsWith("17a#")));
  await range.getByRole("button", { name: "닫기" }).click();
  const size = () => page.evaluate(() => [document.querySelector("header").offsetHeight, document.querySelector(".line .original").offsetHeight]);
  const [header, text] = await size();
  await page.click("#prefs-button");
  await page.getByLabel("아주 넓게").check();
  await page.getByLabel("아주 크게").check();
  await page.getByRole("button", { name: "닫기" }).click();
  const [headerAfter, textAfter] = await size();
  assert.equal(headerAfter, header, "읽기 설정이 상단 배치를 바꿨다");
  assert.ok(textAfter > text, "글자 크기·줄 간격이 본문에 적용되지 않았다");

  // 입력 표기가 달라도 같은 문장을 찾고, 없는 문장 번호로는 다른 줄에 이동하지 않는다.
  const jump = page.getByRole("textbox", { name: "행 또는 절 번호" });
  const go = page.getByRole("button", { name: "이동", exact: true });
  await jump.fill("１７Ａ·２");
  await go.click();
  await page.locator('article.target[data-ref="17a#2"]').waitFor();
  await jump.fill("17a#99999");
  await go.click();
  await page.getByText("그 번호의 줄이 없습니다. 번호를 확인해 주세요.", { exact: true }).waitFor();
  assert.equal(await page.evaluate(() => decodeURIComponent(location.hash)), "#/w/plato-apologia-socratis/at/17a#2");
  assert.equal(await page.locator('article.target[data-ref="17a#2"]').count(), 1);
  await page.goto(`${base}#/w/plato-apologia-socratis/at/${encodeURIComponent("17a#99999")}`);
  await page.getByText("17a#99999 줄을 찾지 못했습니다.").waitFor();
  assert.equal(await page.locator("article.target").count(), 0);

  await page.goto(`${base}#/search/${encodeURIComponent("σωφροσυνη")}`);
  await page.getByText(/원문 100줄 · 번역/).waitFor({ timeout: 60000 });
  await page.getByRole("button", { name: "더 보기" }).click();
  await page.getByText(/원문 200줄 · 번역/).waitFor({ timeout: 60000 });

  await page.goto(`${base}#/w/no-such-work`);
  await page.getByText("없는 작품입니다").first().waitFor();

  let lexRequests = 0;
  page.on("request", request => { if (request.url().includes("/data/lex/")) lexRequests++; });
  await page.goto(`${base}#/dict/${encodeURIComponent("λογου")}`);
  await page.getByText(/원어 사전·형태 분석·문법은 로그인 후/).waitFor();
  assert.equal(lexRequests, 0);

  for (const width of [390, 360]) {
    await page.setViewportSize({ width, height: 700 });
    await page.goto(`${base}#/`);
    const fits = await page.evaluate(() => {
      const nav = document.querySelector("header nav");
      return nav.scrollWidth <= nav.clientWidth && document.documentElement.scrollWidth <= window.innerWidth;
    });
    assert.ok(fits, `${width}px에서 화면이 옆으로 넘친다`);
  }
  // 개인 책갈피: 작품별 필터, 메모 검색, 저장 후 새로고침, 삭제.
  await page.evaluate(() => localStorage.setItem("lyceum.marks", JSON.stringify([
    { slug: "plato-apologia-socratis", ref: "17a#1", memo: "소크라테스 변론" },
    { slug: "plato-crito", ref: "43a#1", memo: "정의와 법" },
  ])));
  await page.goto(`${base}#/marks`);
  await page.getByText("책갈피 2개 중 2개 표시").waitFor();
  const markList = page.locator("#app .recent");
  const markSearch = page.getByRole("searchbox", { name: "책갈피 검색" });
  await page.getByLabel("책갈피 작품").selectOption("plato-crito");
  await page.getByText("책갈피 2개 중 1개 표시").waitFor();
  assert.equal(await markList.locator("li:visible").count(), 1);
  await markSearch.fill("변론");
  await page.getByText("조건에 맞는 책갈피가 없습니다.").waitFor();
  await page.getByLabel("책갈피 작품").selectOption("");
  await page.getByText("책갈피 2개 중 1개 표시").waitFor();
  assert.equal(await markList.locator("li:visible a").getAttribute("href"), "#/w/plato-apologia-socratis/at/17a%231");
  await markSearch.fill("");
  const mark = markList.locator("li").filter({ has: page.locator('a[href="#/w/plato-crito/at/43a%231"]') });
  await mark.getByRole("textbox").fill("정의와 공동체");
  await mark.getByRole("button", { name: "메모 저장" }).click();
  await mark.getByText("저장했습니다.").waitFor();
  await page.reload();
  await page.getByText("책갈피 2개 중 2개 표시").waitFor();
  await markSearch.fill("공동체 정의");
  await page.getByText("책갈피 2개 중 1개 표시").waitFor();
  assert.equal(await mark.getByRole("textbox").inputValue(), "정의와 공동체");
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    "360px에서 책갈피 화면이 옆으로 넘친다");
  await mark.getByRole("button", { name: "빼기" }).click();
  await page.getByText("책갈피 1개 중 0개 표시").waitFor();
  await markSearch.fill("");
  await page.getByText("책갈피 1개 중 1개 표시").waitFor();
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("lyceum.marks")).length), 1);

  // 작품 정리: 순서를 바꾸는 버튼은 배열과 화면을 함께 옮긴다. 읽기 전용에서는 저장하지 않는다.
  await page.goto(`${base}#/catalog`);
  const names = page.locator(".catalog-author summary strong");
  await names.first().waitFor();
  const [one, two] = [await names.nth(0).textContent(), await names.nth(1).textContent()];
  await page.getByRole("button", { name: `${one} 아래로` }).click();
  assert.deepEqual([await names.nth(0).textContent(), await names.nth(1).textContent()], [two, one]);

  // 표기와 핵심어는 한 화면이다. 예전 핵심어 주소도 여기로 온다.
  await page.goto(`${base}#/terms`);
  await page.getByRole("heading", { name: "표기·핵심어" }).waitFor();
  await page.getByRole("heading", { name: "핵심어", exact: true }).waitFor();
  await page.getByText("핵심어 용례는 로그인 후 이용할 수 있습니다.").waitFor();
  assert.deepEqual(page.errors, []);
  await page.close();
}

async function staticWorkPages(browser, base) {
  const page = await open(browser);
  await page.goto(`${base}works/`);
  await page.getByRole("heading", { name: "작품별 서지" }).waitFor();
  await page.locator('a[href="./plato-apologia-socratis/"]').click();
  assert.equal(await page.locator('link[rel="canonical"]').getAttribute("href"),
    "https://exarchivo.com/works/plato-apologia-socratis/");
  await page.getByRole("link", { name: "원문과 번역 읽기" }).click();
  await page.locator("article.line").first().waitFor();
  assert.match(page.url(), /#\/w\/plato-apologia-socratis$/);
  const sitemap = await page.request.get(`${base}sitemap.xml`);
  assert.equal(sitemap.status(), 200);
  assert.match(await sitemap.text(), /exarchivo\.com\/works\/plato-apologia-socratis\//);
  assert.deepEqual(page.errors, []);
  await page.close();
}

async function searchReturn(browser, base) {
  const page = await open(browser);
  const work = { slug: "test-return", title_ko: "돌아가기", author: "Test", author_ko: "시험 저자", lang: "grc" };
  const passages = Array.from({ length: 130 }, (_, i) => ({ seq: i + 1, ref: String(i + 1), text: "σοφος λογος" }));
  const json = (route, value) => route.fulfill({ contentType: "application/json", body: JSON.stringify(value) });
  await page.route("**/data/index.json", route => json(route, [work]));
  await page.route("**/data/test-return.json", route => json(route, { ...work, passages }));
  await page.route("**/data/drafts/test-return.json", route => json(route, {}));
  await page.goto(base + "#/search/" + encodeURIComponent("σοφος λογος") + "/test-return/original");
  await page.getByRole("button", { name: "더 보기", exact: true }).click();
  const link = page.getByRole("link", { name: "돌아가기 125", exact: true });
  await link.click();
  await page.waitForURL("**/#/w/test-return/at/125");
  await page.locator("article.target").waitFor();
  await page.goBack();
  await link.waitFor();
  await page.waitForFunction(() => document.activeElement.textContent === "돌아가기 125");
  assert.equal(await page.locator("#app .recent li").count(), 130);
  await link.click();
  const nav = page.getByRole("navigation", { name: "검색 결과 이동" });
  await nav.getByText("원문 125 / 130").waitFor();
  await nav.getByText("다음 결과 →").click();
  await page.locator('article.target[data-ref="126"]').waitFor();
  await nav.getByText("← 이전 결과").click();
  await page.locator('article.target[data-ref="125"]').waitFor();
  await nav.getByText("검색 목록").click();
  await page.waitForFunction(() => document.activeElement.textContent === "돌아가기 125");
  await page.goto(base + "#/w/test-return/at/124");
  await page.locator('article.target[data-ref="124"]').waitFor();
  assert.equal(await nav.count(), 0);
  assert.deepEqual(page.errors, []);
  await page.close();
}

// 일부 원문 파일이 실패해도 다른 결과와 번역을 보이고, 재검색 시 실패한 파일을 다시 받는다.
async function partialSearch(browser, base) {
  const page = await open(browser);
  const works = ["a", "b", "c"].map((slug) => ({
    slug, title_ko: `시험 ${slug}`, author: "Test", author_ko: "시험 저자",
  }));
  const json = (route, body) => route.fulfill({ contentType: "application/json", body: JSON.stringify(body) });
  await page.route("**/data/index.json", (route) => json(route, works));
  let fail = true;
  let attempts = 0;
  let originalRequests = 0;
  let draftRequests = 0;
  for (const work of works) {
    await page.route(`**/data/${work.slug}.json`, (route) => {
      originalRequests++;
      if (work.slug === "b") {
        attempts++;
        if (fail) return route.fulfill({ status: 503, body: "Unavailable" });
      }
      return json(route, { ...work, passages: [{ ref: "1", text: "Σοφὸς λόγος" }] });
    });
    await page.route(`**/data/drafts/${work.slug}.json`, (route) => {
      draftRequests++;
      return json(route, work.slug === "c" ? { "1": { text: "σοφος λογος 번역" } } : {});
    });
  }
  await page.goto(`${base}#/search/${encodeURIComponent("σοφος λογος")}`);
  await page.getByRole("status").filter({ hasText: "원문 2줄 · 번역 1줄 · 원문 1개 작품을 불러오지 못했습니다" }).waitFor();
  const results = page.locator("#app .recent").first().locator("a");
  assert.deepEqual(await results.allTextContents(), ["시험 a 1", "시험 c 1"]);
  assert.equal(await page.locator("#app .recent").nth(1).locator("a").count(), 1);
  assert.deepEqual(await page.locator("#app .recent .original mark").allTextContents(), ["Σοφὸς λόγος", "Σοφὸς λόγος"]);
  assert.equal(await page.locator("#app .recent .body mark").textContent(), "σοφος λογος");
  assert.equal(await page.locator("#app .recent .body").textContent(), "σοφος λογος 번역");
  assert.equal(attempts, 1);
  fail = false;
  const retry = page.getByRole("button", { name: "다시 검색" });
  await retry.click();
  await page.getByText("원문 3줄 · 번역 1줄", { exact: true }).waitFor();
  assert.deepEqual(await results.allTextContents(), ["시험 a 1", "시험 b 1", "시험 c 1"]);
  assert.equal(attempts, 2);
  assert.equal(await retry.isVisible(), false);

  await page.getByRole("combobox", { name: "찾을 범위" }).selectOption("c");
  await page.getByText("원문 1줄 · 번역 1줄", { exact: true }).waitFor();
  const target = page.getByRole("combobox", { name: "검색 대상" });
  await target.selectOption("translation");
  await page.getByText("번역 1줄", { exact: true }).waitFor();
  assert.equal(new URL(page.url()).hash, `#/search/${encodeURIComponent("σοφος λογος")}/c/translation`);
  assert.equal(await page.getByRole("heading", { name: "원문", exact: true }).count(), 0);
  originalRequests = draftRequests = 0;
  await page.reload();
  await page.getByText("번역 1줄", { exact: true }).waitFor();
  assert.equal(await target.inputValue(), "translation");
  assert.equal(originalRequests, 0);
  assert.equal(draftRequests, 1);

  await target.selectOption("original");
  await page.getByText("원문 1줄", { exact: true }).waitFor();
  assert.equal(new URL(page.url()).hash, `#/search/${encodeURIComponent("σοφος λογος")}/c/original`);
  assert.equal(await page.getByRole("heading", { name: "번역", exact: true }).count(), 0);
  originalRequests = draftRequests = 0;
  await page.reload();
  await page.getByText("원문 1줄", { exact: true }).waitFor();
  assert.equal(await target.inputValue(), "original");
  assert.equal(originalRequests, 1);
  assert.equal(draftRequests, 0);
  assert.deepEqual(page.errors, []);
  await page.close();
}

// 가짜 Supabase: 검토자로 로그인한 상태. 줄 두 개짜리 작품 하나.
async function reviewer(browser, base, colorScheme, {
  withProposal = false,
  accountStatus = { role: "reviewer", admin: false, blocked: false, perms: ["edit", "wiki_edit", "review", "comment"] },
} = {}) {
  const page = await open(browser, { colorScheme });
  const calls = [];
  const user = { id: "u1", aud: "authenticated", app_metadata: { provider: "google" }, user_metadata: { full_name: "시험" } };
  await page.addInitScript((u) => localStorage.setItem("sb-sb-auth-token", JSON.stringify({
    access_token: "a.b.c", refresh_token: "r", token_type: "bearer", expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600, user: u,
  })), user);
  const work = { slug: "plato-crito", lang: "grc", title: "Δοκιμή", title_ko: "시험 작품", author: "Πλάτων", author_ko: "플라톤", source_url: "", license: "x" };
  const rows = ["ἔστι γὰρ οἷον ἀρχὴ τῶν ζῴων.", "ἐπιζητοῦμεν δὲ θεωρῆσαι καὶ γνῶναι."].map((text, i) =>
    ({ id: i + 1, ref: `1a#${i + 1}`, seq: i + 1, text, speaker: "",
      current_revision_id: withProposal && i === 0 ? 11 : null,
      rev: withProposal && i === 0 ? { id: 11, body: "현재 번역 문장입니다.", notes: "", comment: "", is_ai: false } : null, talk: [] }));
  const comments = withProposal ? [
    { id: 21, author_id: "u2", author_name: "연구자 A", kind: "proposal", source: "", body: "현재 번역 문장입니다.", created_at: "2026-12-28T06:00:00Z", author: { display_name: "연구자 A" } },
    { id: 22, author_id: "u3", author_name: "연구자 B", kind: "proposal", source: "", body: "새로운 번역 문장입니다.", created_at: "2026-12-28T06:10:00Z", author: { display_name: "연구자 B" } },
  ] : [];
  await page.route("http://sb.test/**", async (route) => {
    const url = new URL(route.request().url());
    const name = url.pathname.split("/").pop();
    let body = [];
    if (url.pathname.includes("/rpc/")) {
      calls.push([name, route.request().postDataJSON()]);
      body = name === "sync_shelf" ? {} : name === "my_status" ? accountStatus
        : name === "badges" ? { pending: 0, reports: 0, review: 0 } : ["list_line_edits", "my_lines", "my_activity"].includes(name) ? [] : null;
    } else if (name === "works") {
      body = url.search.includes("lines_edited=eq") ? [{ slug: work.slug }]
        : route.request().headers().accept?.includes("pgrst.object") ? work : [work];
    } else if (name === "work_info") body = [{ slug: work.slug, title_ko: "고친 제목", tags: ["대화편"], position: null }];
    else if (name === "work_stats") body = [{ slug: work.slug, total: 2, translated: 1, edited: 0, reviewed: 0, last_at: null, first_empty: "1a#2" }];
    else if (name === "moved_lines") body = url.search.includes("ref=eq.1a%232") ? [{ merged_into: "1a#1" }] : [];
    else if (name === "passages") body = rows;
    else if (name === "comments") body = comments;
    else if (name === "user") body = user;
    await route.fulfill({
      status: 200, contentType: "application/json", body: JSON.stringify(body),
      headers: {
        "content-range": `0-1/${Array.isArray(body) ? body.length : 1}`, "access-control-allow-origin": "*",
        "access-control-allow-headers": "*", "access-control-allow-methods": "*", "access-control-expose-headers": "content-range",
      },
    });
  });
  const dialogs = [];
  page.on("dialog", (dialog) => { dialogs.push(dialog.message()); dialog.accept(); });
  return { page, calls, dialogs, base };
}

// 운영 역할 표시와 기여 승인은 서로 독립적이며 실제 관리 메뉴는 그대로 유지된다.
async function accountRolesSmoke(browser, base) {
  const cases = [
    [{ role: "pending", admin: true, superadmin: true, it_admin: true }, "수퍼어드민", null, true, true],
    [{ role: "pending", admin: true, it_admin: true }, "관리자 · IT 관리자", null, true, true],
    [{ role: "pending", admin: false, it_admin: true }, "IT 관리자", "IT 관리자 계정입니다. 편집 권한은 별도로 지정합니다.", false, true],
    [{ role: "reviewer", admin: false, it_admin: true }, "IT 관리자 · 검토자", null, false, true],
    [{ role: "pending", admin: false }, "읽기 전용", "읽기 전용 계정입니다. 편집 권한은 관리자에게 문의하세요.", false, false],
    [{ role: "reviewer", admin: false, blocked: true }, "수정 제한", "이 계정은 수정이 제한되어 있습니다.", false, false],
  ];
  for (const [accountStatus, label, notice, admin, itAdmin] of cases) {
    const { page } = await reviewer(browser, base, "light", {
      accountStatus: { blocked: false, perms: [], name: "역할 시험", ...accountStatus },
    });
    try {
      await page.goto(`${base}#/me`);
      // 초기 로그인 상태 대신 서버에서 받은 계정 상태가 반영될 때까지 기다린다.
      await page.waitForFunction(() => document.querySelector("#user-name")?.textContent === "역할 시험 님");
      await page.waitForFunction(expected => [...document.querySelectorAll(".account dt")].find(dt => dt.textContent === "역할")?.nextElementSibling?.textContent === expected, label);
      const banner = page.locator("#banner");
      assert.equal(await banner.evaluate(el => el.hidden), notice === null);
      if (notice) assert.equal(await banner.textContent(), notice);
      assert.equal(await page.locator("#admin-link").evaluate(el => !el.hidden), admin);
      assert.equal(await page.locator("#it-admin-link").evaluate(el => !el.hidden), itAdmin);
      assert.deepEqual(page.errors, []);
    } finally {
      await page.close();
    }
  }
}

async function librarySmoke(browser, base) {
  const page = await open(browser);
  const send = (route, data) => route.fulfill({ contentType: "application/json", body: JSON.stringify(data) });
  await page.route("**/search/reading.json", route => send(route, [
    { work_slug: "plato-apologia-socratis", kind: "further", title: "지혜 연구" },
  ]));
  await page.route("**/data/reading/plato-apologia-socratis.json", route => send(route, {
    translations: [], further: [{ cite: "지혜 연구", group: "기타" }],
  }));
  await page.goto(base + "#/search/" + encodeURIComponent("지혜"));
  await page.getByRole("region", { name: "철학 사전" }).getByRole("link", { name: /지혜/ }).first().waitFor();
  await page.getByRole("region", { name: "참고문헌" }).getByRole("link", { name: /지혜 연구/ }).click();
  const input = page.getByLabel("참고문헌 검색");
  await input.waitFor();
  assert.equal(await input.inputValue(), "지혜");
  assert.deepEqual(page.errors, []);
  await page.close();
}

async function communitySmoke(browser, base) {
  const { page, calls } = await reviewer(browser, base, "light");
  const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
  const tables = {
    work_posts: [{ id: 1, author_id: "u2", body: "용어 토론", writer: { display_name: "기여자 갑" } }],
    goal_progress: [{ target: 80, total: 100, reviewed: 60, recent: 30, due: "2027-02-01" }],
    public_contributions: [{ member: "u2", display_name: "기여자 갑", slug: "plato-crito", kind: "translation", actions: 3 }],
  };
  for (const [table, rows] of Object.entries(tables)) {
    await page.route("http://sb.test/**/" + table + "*", route =>
      route.fulfill({ status: 200, headers, contentType: "application/json", body: JSON.stringify(rows) }));
  }
  await page.goto(base + "#/work/plato-crito");
  await page.getByText("원전 판본 정보").click();
  await page.getByText("저본·판본", { exact:true }).first().waitFor();
  await page.getByRole("button", { name: "작품 구독", exact: true }).click();
  await page.getByText("작품 구독 해제").waitFor();
  assert.ok(calls.some(([name, args]) => name === "follow_work" && args.p_on && args.p_member === "u1"));
  await page.getByText("작품 토론", { exact: true }).click();
  await page.getByText("답글 쓰기").click();
  await page.getByLabel("작품 토론 내용").fill("새로운 의견");
  await page.getByText("공개 글 등록").click();
  await page.getByText("새 주제", { exact: true }).waitFor();
  assert.ok(calls.some(([name, args]) => name === "post_work" && args.p_parent === 1 && args.p_slug === "plato-crito"));
  await page.getByText("검토 마일스톤").click();
  await page.getByText(/약 20일 예상/).waitFor();
  assert.equal(await page.getByText("목표 저장").count(), 0);
  await page.getByText("공개 기여자 프로필", { exact: true }).click();
  await page.getByRole("link", { name: "기여자 갑" }).click();
  await page.getByText("번역 · 3회").waitFor();
  await page.goto(base + "#/w/plato-crito");
  await page.getByText("읽기·연구 도구").click();
  await page.getByText("연구 노트·단어장", { exact: true }).click();
  await page.getByLabel("연구 메모").fill("로컬 연구");
  await page.getByText("강조·메모 저장").click();
  const notes = () => page.evaluate(() => JSON.parse(localStorage.getItem("lykeion.notes.v1.u1")));
  const snapshot = [{ version: 3, entries: [{ ...(await notes())[0], note: "계정 연구" }] }];
  await page.route("http://sb.test/**/research_notes*", route =>
    route.fulfill({ status: 200, headers, contentType: "application/json", body: JSON.stringify(snapshot) }));
  await page.getByRole("button", { name: "계정에 올리기", exact: true }).click();
  await page.getByText(/계정에서 먼저 합쳐/).waitFor();
  for (let i = 0; i < 2; i++) {
    await page.getByRole("button", { name: "계정에서 합치기", exact: true }).click();
    await page.getByText(/기기에 합쳤습니다/).waitFor();
  }
  assert.deepEqual((await notes()).map(n => n.note), ["로컬 연구", "계정 연구"]);
  snapshot[0] = {version:4,entries:await notes()};
  const merge = page.getByRole("button", { name: "계정에서 합치기", exact: true });
  await merge.click();
  await page.getByText(/기기에 합쳤습니다/).waitFor();
  snapshot[0] = {version:5,entries:[]};
  await merge.click();
  await page.waitForFunction(() => localStorage.getItem("lykeion.notes.v1.u1") === "[]");
  let filter;
  await page.route("http://sb.test/**/resource_search*", route => {
    filter = new URL(route.request().url()).searchParams.get("searchable");
    return route.fulfill({ status: 200, headers, contentType: "application/json", body: JSON.stringify([
      { id: 4, work_slug: "plato-crito", kind: "further", title: "Café 연구" },
    ]) });
  });
  await page.goto(base + "#/search/cafe/plato-crito/resources");
  await page.getByRole("link", {name:/Café 연구/}).waitFor();
  assert.equal(filter,"like.%cafe%");
  await page.route("http://sb.test/**/revisions?*", route =>
    route.fulfill({status:200,headers,contentType:"application/json",body:JSON.stringify({
      id:17,body:"인용할 번역",source_at_save:{slug:"plato-crito",ref:"1a#1",text:"저장된 원문"},
      passage:{work_slug:"plato-crito",ref:"1a#1",text:"달라진 본문",current_revision_id:19},
    })}));
  await page.goto(base+"#/revision/plato-crito/1a%231/17");
  await page.getByText("저장된 원문", {exact:true}).waitFor();
  await page.getByText("변경된 현재 원문").click();
  await page.getByText("달라진 본문",{exact:true}).waitFor();
  assert.deepEqual(page.errors, []);
  await page.close();
}

// 여러 번역안을 현재 번역과 대조하고, 모바일에서는 한 열로 읽는다.
async function proposalComparison(browser, base) {
  const { page } = await reviewer(browser, base, "light", { withProposal: true });
  await page.goto(`${base}#/w/plato-crito`);
  const first = page.locator("article.line").first();
  await first.getByText("사람 수정 · 미검토").waitFor();
  await first.getByText("검토 체크리스트 · 0/4").click();
  await first.getByLabel("누락·첨가").check();
  await first.getByText("검토 체크리스트 · 1/4").click();
  await first.getByRole("button", { name: "이 줄의 도구" }).click();
  await first.getByRole("button", { name: /주석·토론/ }).click();
  await page.getByRole("heading", { name: "번역안 비교 (2)" }).waitFor();
  await page.getByRole("button", { name: "남기기" }).waitFor(); // 검토자 권한이 준비된 뒤 채택 단추를 확인한다.
  assert.equal(await page.locator(".proposal-card").count(), 3, "현재 번역과 두 번역안이 비교되어야 한다");
  assert.equal(await page.locator(".proposal-diff ins").count() > 0, true, "추가된 낱말이 표시되어야 한다");
  assert.equal(await page.locator(".proposal-diff del").count() > 0, true, "삭제된 낱말이 표시되어야 한다");
  assert.equal(await page.getByRole("button", { name: "채택" }).count(), 2, "검토자에게 두 채택 단추가 보여야 한다");
  await page.setViewportSize({ width: 390, height: 700 });
  await page.getByText("번역안끼리 대조").click();
  await page.locator(".proposal-pair ins").first().waitFor();
  assert.match(await page.locator(".proposal-pair").innerText(), /새로운/);
  const columns = await page.locator(".proposal-grid").evaluate((element) => getComputedStyle(element).gridTemplateColumns.split(" ").length);
  assert.equal(columns, 1, "모바일 번역안 비교는 한 열이어야 한다");
  assert.deepEqual(page.errors, []);
  await page.close();
}

// 관리자가 고친 제목과 태그가 목록에 보이고, 태그를 누르면 모아 본다. 진행률 그래프도 뜬다.
async function catalogHome(browser, base) {
  const { page } = await reviewer(browser, base, "light");
  await page.goto(`${base}#/tag/${encodeURIComponent("대화편")}`);
  await page.getByRole("link", { name: "고친 제목" }).first().waitFor();
  await page.locator(".donut").waitFor();
  const chip = page.getByRole("button", { name: "대화편 1" });
  assert.equal(await chip.getAttribute("aria-pressed"), "true");
  await chip.click();
  assert.equal(await chip.getAttribute("aria-pressed"), "false");
  assert.deepEqual(page.errors, []);
  await page.close();
}


async function mobileTranslationEditor(browser, base) {
  const { page } = await reviewer(browser, base, "light", { withProposal: true });
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto(`${base}#/w/plato-crito`);
  const first = page.locator("article.line").first();
  await first.getByRole("button", { name: "수정", exact: true }).click();
  const fields = await first.locator(".translation form textarea").evaluateAll((nodes) =>
    nodes.map((node) => ({ width: node.getBoundingClientRect().width,
      parentWidth: node.parentElement.getBoundingClientRect().width,
      minHeight: parseFloat(getComputedStyle(node).minHeight) })));
  assert.equal(fields.length, 2, "번역문과 주석 입력란이 모두 보여야 한다");
  assert.ok(fields.every((field) => field.width > 250), "모바일 입력란이 충분히 넓지 않다");
  assert.ok(fields.every((field) => field.width <= field.parentWidth), "입력란이 라벨 영역을 넘는다");
  assert.ok(fields[0].minHeight >= 90, "번역문 입력란의 높이가 부족하다");
  assert.ok(fields[1].minHeight >= 70, "주석 입력란의 높이가 부족하다");
  assert.deepEqual(page.errors, []);
  await page.close();
}

async function reviewerTools(browser, base, colorScheme) {
  const { page, calls, dialogs } = await reviewer(browser, base, colorScheme);
  await page.goto(`${base}#/w/plato-crito`);
  const first = page.locator("article.line").first();
  const more = first.getByRole("button", { name: "이 줄의 도구" });
  const edit = first.getByRole("button", { name: "줄 고치기" });
  await more.waitFor();
  assert.equal(await edit.isVisible(), false, "도구는 접혀 있어야 한다");

  // 키보드만으로: ⋯ 열기 -> Tab으로 "줄 고치기" -> 낱말 고르기.
  const focused = () => page.evaluate(() => {
    const element = document.activeElement;
    return { text: element.textContent, editor: Boolean(element.closest(".line-edit")), outline: getComputedStyle(element).outlineStyle, opacity: getComputedStyle(element).opacity };
  });
  const tabTo = async (text, inEditor = false) => {
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press("Tab");
      const now = await focused();
      if (now.text === text && (!inEditor || now.editor)) return now;
    }
    throw new Error(`Tab으로 "${text}"에 가지 못했다`);
  };
  await more.focus();
  await page.keyboard.press("Enter");
  const onEdit = await tabTo("줄 고치기");
  assert.notEqual(onEdit.outline, "none", "초점 표시가 없다");
  assert.equal(onEdit.opacity, "1", "초점이 간 단추가 보이지 않는다");
  await page.keyboard.press("Enter");
  await first.locator(".line-edit").waitFor();

  for (const [label, locator] of [["도구 단추", edit], ["낱말", first.locator(".words button").first()], ["안내문", first.locator(".line-edit > p.notes")]]) {
    const ratio = await contrast(locator);
    assert.ok(ratio >= 4.5, `${colorScheme} 화면에서 ${label} 대비가 낮다: ${ratio.toFixed(2)}`);
  }

  await tabTo("οἷον", true);
  await page.keyboard.press("Enter");
  await page.waitForTimeout(500);
  assert.deepEqual(calls.find(([name]) => name === "split_line")?.[1], { p_passage: 1, p_head: "ἔστι γὰρ " });
  assert.match(dialogs.at(-1), /이렇게 나눌까요/);

  await more.click();
  await edit.click();
  await first.getByRole("button", { name: "다음 줄과 합치기" }).click();
  await page.waitForTimeout(500);
  assert.deepEqual(calls.find(([name]) => name === "merge_line")?.[1], { p_passage: 1 });

  // 합쳐 없앤 줄의 옛 주소는 앞 줄로 간다.
  await page.goto(`${base}#/w/plato-crito/at/${encodeURIComponent("1a#2")}`);
  await page.locator('article.target[data-ref="1a#1"]').waitFor();
  assert.equal(await page.getByText("줄을 찾지 못했습니다").count(), 0);
  // 대문자와 마침표로 적은 옛 번호도 같은 이동 기록을 찾아야 한다.
  const movedLookup = page.waitForResponse(response => response.url().includes("/moved_lines?") && response.url().includes("ref=eq.1a%232"));
  await page.goto(`${base}#/w/plato-crito/at/${encodeURIComponent("1A.2")}`);
  await movedLookup;
  await page.locator('article.target[data-ref="1a#1"]').waitFor();
  assert.equal(await page.getByText("줄을 찾지 못했습니다").count(), 0);
  assert.deepEqual(page.errors, []);
  await page.close();
}

const servers = [];
let browser;
try {
  const plain = await serve("plain", {});
  const mocked = await serve("mocked", { url: "http://sb.test", key: "test-key" });
  servers.push(plain.server, mocked.server);
  browser = await chromium.launch();
  const researchPage = await open(browser);
  await researchPage.goto(plain.base + "#/w/plato-apologia-socratis");
  const tools = researchPage.locator(".research");
  await tools.getByText("읽기·연구 도구").click();
  await researchPage.getByText("본문으로 건너뛰기").focus();
  await researchPage.keyboard.press("Enter");
  assert.equal(await researchPage.evaluate(() => document.activeElement.id), "app");
  await tools.getByText("구절 상호 참조").click();
  await tools.getByLabel("연결할 작품").selectOption("plato-apologia-socratis");
  await tools.getByLabel("상대 구절").fill("17a#2");
  await tools.getByText("구절 연결", { exact: true }).click();
  await tools.getByText(/연결을 저장했습니다/).waitFor();
  await tools.getByLabel("연결할 현재 구절").selectOption({ label: "17a#2" });
  await tools.getByText(/역참조 ←/).waitFor();
  await tools.getByText("저장한 연결 전체 검사").click();
  await tools.getByText(/연결 1개 검사 · 확인 필요 0건/).waitFor();
  const backup = researchPage.waitForEvent("download");
  await tools.getByText("구절 연결 JSON 백업").click();
  const file = await (await backup).path();
  await tools.getByText("연결 삭제").click();
  researchPage.once("dialog", d => d.accept());
  await tools.getByLabel("구절 연결 JSON 복원").setInputFiles(file);
  await tools.getByText("복원 완료 · 1개 추가").waitFor();
  await tools.getByText(/역참조 ←/).waitFor();
  await tools.getByText("오프라인 읽기·학술 자료").click();
  const offline = researchPage.waitForEvent("download");
  await tools.getByText("오프라인 HTML 저장").click();
  const html = await readFile(await (await offline).path(), "utf8");
  assert.match(html, /17a#2/);
  assert.doesNotMatch(html, /<script|<iframe|<img/i);
  await tools.getByText("어형 빈도").click();
  await tools.locator("ol li").first().waitFor();
  const old = { ref: "17a#1", original: "이전 원문", translation: "이전 번역", translation_status: "reviewed" };
  const compare = passages => tools.getByLabel(/이전 판과 대조/).setInputFiles({
    name: "old.json", mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({ format: "exarchivo-passage-export", version: 1,
      work: { slug: "plato-apologia-socratis" }, passages })),
  });
  await compare([old, old]);
  await tools.getByText(/중복된 줄 번호/).waitFor();
  await compare([old, { ...old, ref: "missing", original: "<img src=x>" }]);
  await tools.getByText(/일치하는 번호 1줄 · 변경 1줄/).waitFor();
  const result = tools.locator(".comparison");
  assert.equal(await result.locator("a").getAttribute("href"), "#/w/plato-apologia-socratis/at/17a%231");
  const filter = tools.getByLabel("대조 결과 필터");
  await filter.selectOption({ label: "원문 변경 · 1줄" });
  assert.match(await result.innerText(), /이전 원문/);
  assert.doesNotMatch(await result.innerText(), /이전 번역/);
  await filter.selectOption({ label: "파일에만 있음 · 1줄" });
  assert.equal(await result.locator("img, a").count(), 0);
  assert.match(await result.innerText(), /<img src=x>/);
  await compare([{ ...old, ref: "unknown" }]);
  await tools.getByText(/공통 줄 번호가 없어/).waitFor();
  await tools.getByText("연구 노트·단어장", { exact: true }).click();
  await tools.getByLabel("연구 메모").fill("저장 시험");
  await tools.getByText("강조·메모 저장").click();
  await researchPage.locator('article[data-mark="노랑"]').first().waitFor();
  await tools.getByText("내 기록 · 1").click();
  await tools.locator("blockquote").first().waitFor();
  const downloadNotes = researchPage.waitForEvent("download");
  await tools.getByText("표시된 모음 내보내기").click();
  assert.match(await readFile(await (await downloadNotes).path(), "utf8"), /저장 시험/);
  await tools.getByText("학술 인용 생성").click();
  await tools.getByLabel("인용 양식").selectOption("BibTeX");
  assert.match(await tools.getByLabel("서지 인용문").inputValue(), /@misc/);
  await researchPage.reload();
  await researchPage.locator('article[data-mark="노랑"]').first().waitFor();
  await researchPage.goto(plain.base + "#/author/plato");
  await researchPage.locator('a[href="#/work/plato-apologia-socratis"]').first().click();
  await researchPage.getByText("원전 병렬 읽기", { exact: true }).click();
  await researchPage.getByLabel("오른쪽 작품").selectOption("plato-crito");
  await researchPage.locator('.parallel-text a[href*="plato-crito"]').first().waitFor();
  await researchPage.getByLabel("왼쪽 줄 번호").fill("21b#3");
  await researchPage.getByLabel("왼쪽 줄 번호").press("Enter");
  await researchPage.locator('.parallel-text a[href*="21b%233"]').first().waitFor();
  assert.deepEqual(researchPage.errors, []);
  await researchPage.close();
  const conceptsPage = await open(browser);
  await conceptsPage.goto(plain.base + "#/concepts");
  await conceptsPage.getByLabel("철학 개념 검색").fill("σοφια");
  await conceptsPage.getByRole("link", { name: "지혜", exact: true }).click();
  await conceptsPage.getByRole("link", { name: "소크라테스의 변명 20d·5" }).click();
  await conceptsPage.locator("article.target summary").filter({hasText:"관련 원전"}).click();
  await conceptsPage.locator("article.target").getByRole("link", { name: "고백록 1.1·1" }).click();
  await conceptsPage.locator('article.target[data-ref="1.1#1"]').waitFor();
  assert.deepEqual(conceptsPage.errors, []);
  await conceptsPage.close();
  {
    const page = await open(browser);
    await page.setViewportSize({width:360,height:740});
    await page.goto(plain.base);
    assert.equal(await page.locator('header a[href="#/dashboard"], header a[href="#/damaged"]').count(),0);
    await page.getByText("추천 독서 순서",{exact:true}).click();
    await page.getByLabel("추천 독서 경로").selectOption("1");
    await page.goto(plain.base + "#/w/plato-apologia-socratis/at/21b%233");
    await page.waitForFunction(() => JSON.parse(localStorage.getItem("exarchivo.positions.guest"))?.[0]?.ref === "21b#3");
    await page.goto(plain.base + "#/w/plato-crito/at/44a%231");
    await page.waitForFunction(() => JSON.parse(localStorage.getItem("exarchivo.positions.guest"))?.length === 2);
    await page.goto(plain.base + "#/work/plato-apologia-socratis");
    await page.reload();
    await page.getByText("이어서 읽기 21b").click();
    await page.locator('article.target[data-ref="21b#3"]').waitFor();
    await page.getByText("작품 검색",{exact:true}).click();
    await page.getByLabel("작품 안에서 검색").fill("ανδρες");
    await page.getByRole("button",{name:"찾기",exact:true}).click();
    await page.getByText("다음 일치 문장").click();
    await page.locator("article.target .original mark").first().waitFor();
    await page.evaluate(() => localStorage.setItem("lykeion.notes.v1.guest", JSON.stringify([
      {slug:"plato-crito",ref:"44a#1",word:"λόγος",note:"시험 기록",color:"노랑"}])));
    await page.goto(plain.base + "#/marks");
    await page.getByLabel("개인 기록 통합 검색").fill("시험 기록");
    await page.getByLabel("기록 종류").selectOption({label:"단어장"});
    await page.getByText("1건",{exact:true}).first().waitFor();
    assert.deepEqual(page.errors,[]);
    await page.close();
  }
  {
    const {page} = await reviewer(browser, mocked.base, "light");
    await page.addInitScript(() => sessionStorage.setItem("exarchivo.login.return",
      JSON.stringify({ href:"#/w/plato-crito/at/1a%231", at:Date.now() })));
    await page.route("**/rpc/reading_month", route => route.fulfill({
      headers: {"access-control-allow-origin":"*", "access-control-allow-headers":"*"},
      json: {days:[], progress:[], goal:5}
    }));
    await page.goto(mocked.base);
    await page.locator('article.target[data-ref="1a#1"]').waitFor();
    assert.equal(await page.evaluate(() => sessionStorage.getItem("exarchivo.login.return")), null);
    await page.goto(mocked.base + "#/");
    await page.locator(".personal-home progress").waitFor();
    await page.getByText("연구 현황",{exact:true}).click();
    await page.locator(".research-panel").getByText("수록 작품").waitFor();
    await page.locator(".research-panel").getByText("전체 번역",{exact:true}).waitFor();
    await page.locator(".personal-home a[href='#/me']").click();
    await page.getByText("개인 데이터 관리",{exact:true}).click();
    await page.evaluate(() => {
      sessionStorage.setItem("lykeion.search.v1.u1","[]");
      sessionStorage.setItem("lykeion.search.v1.u2","[]");
    });
    const file = page.waitForEvent("download");
    await page.getByText("내 독서 데이터 다운로드 (JSON)").click();
    assert.match((await file).suggestedFilename(), /^exarchivo-/);
    await page.getByText("최근 검색 지우기").click();
    assert.deepEqual(await page.evaluate(() => ["u1","u2"].map(id => sessionStorage.getItem("lykeion.search.v1."+id))), [null,"[]"]);
    await page.close();
  }
  {
    const page = await open(browser);
    await page.setViewportSize({width:360,height:700});
    const url = plain.base + "#/w/plato-apologia-socratis/at/21b%233";
    await page.goto(url);
    await page.locator("article.target").waitFor();
    await page.getByLabel("본문 표시 방식").selectOption("source");
    await page.getByText("다음 문단",{exact:true}).click();
    await page.locator('article.target[data-ref^="21c"]').waitFor();
    assert.ok(await page.locator(".reader-step progress").evaluate(p => p.value > 0));
    await page.getByText("이전 독서 위치로").click();
    await page.locator('article.target[data-ref="21b#3"]').waitFor();
    await page.goto(plain.base + "#/search/" + encodeURIComponent("플라툰"));
    await page.getByText("혹시 ‘플라톤’인가요?").first().click();
    await page.locator(".crumbs").filter({hasText:"플라톤"}).waitFor();
    await page.close();
  }
  {
    const settings = {};
    const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
    for (const device of [1, 2]) {
      const { page } = await reviewer(browser, mocked.base, "light");
      await page.route("http://sb.test/**/reader_settings", route => {
        if (route.request().method() === "OPTIONS") return route.fulfill({ headers, json: {} });
        const args = route.request().postDataJSON();
        assert.equal(args.p_user, "u1");
        Object.assign(settings, args.p_patch);
        return route.fulfill({ headers, json: settings });
      });
      await page.goto(mocked.base + "#/work/plato-crito");
      const speed = page.getByLabel("원문 읽기 속도");
      await speed.waitFor();
      await page.click("#prefs-button");
      await page.locator("#prefs").getByText(device === 1 ? "설정을 바꾸면 계정에 저장됩니다." : "계정과 동기화했습니다.").waitFor();
      if (device === 1) {
        await page.getByLabel("세피아").check();
        await page.getByLabel("아주 크게").check();
        await page.locator("#prefs").getByText("계정과 동기화했습니다.").waitFor();
        assert.equal(settings.size, "xlarge");
      } else {
        assert.equal(await page.locator("html").getAttribute("data-theme"), "sepia");
        assert.ok(await page.getByLabel("아주 크게").isChecked());
      }
      await page.keyboard.press("Escape");
      const duration = page.locator(".overview output");
      const before = await duration.textContent();
      await speed.selectOption("100");
      assert.notEqual(await duration.textContent(), before);
      await page.close();
    }
    const publicPage = await open(browser);
    let bodies = 0;
    await publicPage.route("http://sb.test/**", route => {
      const url = new URL(route.request().url());
      let json = [];
      const v = { slug: "soul", version: 2, name: "영혼", summary: "설명 보완", writer: { display_name: "기여자" } };
      if (url.pathname.endsWith("/wiki_dictionary")) json = [{ ...v, terms: "ψυχή", body: "첫판" }];
      if (url.pathname.endsWith("/wiki_versions")) {
        if (url.searchParams.get("select") === "*") {
          bodies++;
          const version = Number(url.searchParams.get("version").slice(3));
          json = [{ ...v, version, terms: "ψυχή", body: version === 1 ? "첫판" : "수정판" }];
        } else json = [v];
      }
      return route.fulfill({ headers, json });
    });
    await publicPage.goto(mocked.base + "#/concepts");
    await publicPage.getByText("최근 변경 내역", { exact: true }).click();
    await publicPage.getByText("설명 보완").waitFor();
    assert.equal(bodies, 0);
    await publicPage.getByText("직전 판과 비교").click();
    await publicPage.locator(".wiki ins").filter({ hasText: "수정판" }).waitFor();
    assert.equal(bodies, 2);
    await publicPage.close();
  }
  {
    const guest = await open(browser);
    await guest.route("http://sb.test/**", route => route.fulfill({ json: [], headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*" } }));
    await guest.goto(mocked.base + "#/dict/" + encodeURIComponent("λογου"));
    await guest.getByText(/원어 사전·형태 분석·문법은 로그인 후/).waitFor();
    await guest.close();
    const { page } = await reviewer(browser, mocked.base, "light");
    let authorized = false;
    await page.route("**/data/lex/dict/grc/3bb.json.gz", route => {
      authorized = route.request().headers().authorization === "Bearer a.b.c";
      return route.fulfill({ contentType: "application/json",
        body: JSON.stringify({ "λογου": { "λόγος": { forms: ["남성 속격 단수"], entries: [] } } }) });
    });
    await page.goto(mocked.base + "#/dict/" + encodeURIComponent("λογου"));
    await page.getByRole("heading", { name: "λόγος" }).waitFor();
    await page.getByText("남성 속격 단수").waitFor();
    assert.ok(authorized);
    await page.setViewportSize({ width: 360, height: 700 });
    let record;
    await page.route("http://sb.test/**/rpc/*reading*", route => {
      const req = route.request();
      const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
      if (req.method() === "OPTIONS") return route.fulfill({ headers, json: {} });
      if (req.url().endsWith("/log_reading")) {
        const args = req.postDataJSON();
        assert.equal(args.p_user, "u1");
        record = { slug: args.p_slug, day: args.p_day, ref: args.p_ref, reached: 1, total: 2 };
        return route.fulfill({ headers, json: record });
      }
      return route.fulfill({ headers, json: { days: [record], progress: [record] } });
    });
    await page.route("**/data/lex/**", route => route.fulfill({ json: {} }));
    await page.goto(mocked.base + "#/w/plato-crito");
    await page.locator(".reader-bar").getByText("기록", { exact: true }).click();
    await page.getByText("여기까지 읽음", { exact: true }).click();
    await page.getByText(/오늘 기록한 가장 먼 지점.*50%/).waitFor();
    await page.keyboard.press("Escape");
    await page.locator(".original .w").first().click();
    await page.getByText("단어장에 추가").click();
    await page.getByLabel("연구 메모").fill("시험 단어 뜻");
    await page.getByText("강조·메모 저장").click();
    await page.goto(mocked.base + "#/marks");
    await page.getByText("독서 달력과 작품별 진행률").click();
    await page.getByText(/1일 독서/).waitFor();
    await page.getByText(/이 기기 단어장 · 1개/).click();
    await page.getByText("뜻 확인").click();
    await page.getByText("내일 다시").click();
    await page.getByText(/다음 복습일/).waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.close();
  }
  {
    const {page} = await reviewer(browser,mocked.base,"light");
    await page.setViewportSize({width:360,height:740});
    await page.route("**/wiki_dictionary*", route => route.fulfill({
      headers: {"access-control-allow-origin":"*", "access-control-allow-headers":"*"},
      json:[{slug:"origin", name:"근원", terms:"ἀρχή", version:2, approved:2, latest:3,
        body:"사물의 시작을 뜻합니다.\n[[soul]]"}, {slug:"soul",name:"영혼",terms:"ψυχή",body:"삶의 주체"}]
    }));
    await page.goto(mocked.base+"#/w/plato-crito/at/1a%231");
    const word = page.locator(".original .w").filter({hasText:"ἀρχὴ"}).first();
    await word.scrollIntoViewIfNeeded();
    await word.selectText();
    const popup = page.locator(".concept-preview");
    await popup.getByText("사물의 시작을 뜻합니다.").waitFor();
    await popup.locator('a[href="#/concepts/soul"]').waitFor();
    await popup.locator('a[href="#/concepts/origin"]').waitFor();
    await page.keyboard.press("Escape");
    await popup.waitFor({state:"hidden"});
    assert.deepEqual(page.errors,[]);
    await page.close();
  }
  await wikiSmoke(browser, mocked.base, reviewer);
  await communitySmoke(browser, mocked.base);
  await librarySmoke(browser, plain.base);
  await readOnly(browser, plain.base);
  await staticWorkPages(browser, plain.base);
  await readingPositionSmoke(browser, plain.base);
  await partialSearch(browser, plain.base);
  await searchReturn(browser, plain.base);
  await bibliographySmoke(browser, plain.base);
  await bibliographyRecoverySmoke(browser, mocked.base, reviewer);
  await catalogHome(browser, mocked.base);
  await catalogOrderSmoke(browser, mocked.base, reviewer);
  await accountRolesSmoke(browser, mocked.base);
  await reviewQueueSmoke(browser, mocked.base, reviewer);
  await proposalComparison(browser, mocked.base);
  await mobileTranslationEditor(browser, mocked.base);
  for (const scheme of ["light", "dark"]) await reviewerTools(browser, mocked.base, scheme);
  console.log("SMOKE TESTS PASSED");
} finally {
  await browser?.close();
  for (const server of servers) await server.close();
  await rm(out, { recursive: true, force: true });
}
