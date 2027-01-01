import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resourceCitation, resourceMatches, resourceUrl } from "../src/resource-format.js";
import { termsSmoke } from "./terms.mjs";

const book = { kind: "translation", title: "시험 고전", author: "홍길동", publisher: "시험사", year: "2024", isbn: "978-1-2345-6789-0", note: "윤리 연구" };
const article = { kind: "further", title: "Étude sur le λόγος (2025).", grp: "최근 연구", note: "원문 주석", url: "https://example.org/article" };
assert.ok(resourceMatches(book, "2024 홍길동 연구"));
assert.ok(resourceMatches(book, "9781234567890"));
assert.ok(resourceMatches(article, "etude λογος"));
assert.ok(resourceMatches(article, "최근 연구"));
assert.ok(!resourceMatches(article, "홍길동"));
assert.equal(resourceCitation(book), "홍길동 옮김 · 『시험 고전』 · 시험사 · 2024 · ISBN 978-1-2345-6789-0");
assert.equal(resourceCitation(article), "Étude sur le λόγος (2025).\nhttps://example.org/article");
assert.equal(resourceCitation({ kind: "further", title: "불완전한 서지" }), "불완전한 서지");
for (const url of ["javascript:alert(1)", "http://example.org", "https://[broken", "https://user:pass@example.org", "https://exa mple.org", null]) {
  assert.equal(resourceUrl(url), null);
}
assert.equal(resourceUrl("https://example.org/a")?.hostname, "example.org");

// 기존 빌드에 읽기 전용 서지 fixture를 붙여 실제 화면에서 점검한다.
export async function bibliographySmoke(browser, base) {
  const page = await browser.newPage({ viewport: { width: 360, height: 700 } });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: async (text) => { window.copiedResource = text; } },
    });
  });
  await page.route("**/data/reading/plato-apologia-socratis.json", (route) => route.fulfill({
    contentType: "application/json",
    body: JSON.stringify({
      translations: [{ translator: book.author, title: book.title, publisher: book.publisher, year: book.year, isbn: book.isbn, note: book.note }],
      further: [
        { cite: article.title, group: article.grp, note: article.note, url: article.url },
        { cite: "잘못된 링크", group: "기타", url: "https://[broken" },
      ],
    }),
  }));
  try {
    await page.goto(`${base}#/reading/plato-apologia-socratis`);
    await page.getByText("서지 3개 중 3개 표시").waitFor();
    const search = page.getByRole("searchbox", { name: "참고문헌 검색" });
    await search.fill("홍길동 연구");
    await page.getByText("서지 3개 중 1개 표시").waitFor();
    assert.equal(await page.locator(".resource-list > li:visible").count(), 1);
    await page.getByRole("button", { name: "서지 복사: 시험 고전" }).click();
    await page.getByText("서지를 복사했습니다.").waitFor();
    assert.equal(await page.evaluate(() => window.copiedResource), resourceCitation(book));
    const exportFile = async (name) => {
      const [download] = await Promise.all([
        page.waitForEvent("download"),
        page.getByRole("button", { name, exact: true }).click(),
      ]);
      return { filename: download.suggestedFilename(), text: await readFile(await download.path(), "utf8") };
    };
    const ris = await exportFile("표시된 서지 RIS");
    assert.match(ris.filename, /\.ris$/);
    assert.match(ris.text, /TI  - 시험 고전/);
    assert.doesNotMatch(ris.text, /Étude/);
    await search.fill("etude λογος");
    await page.getByRole("link", { name: "example.org" }).waitFor();
    assert.equal(await page.locator(".resource-list > li:visible").count(), 1);
    const bib = await exportFile(`BibTeX 내보내기: ${article.title}`);
    assert.match(bib.filename, /\.bib$/);
    assert.match(bib.text, /title = \{Étude sur le λόγος \(2025\)\.\}/);
    await search.fill("없는 검색어");
    await page.getByText("검색 조건에 맞는 서지가 없습니다.").waitFor();
    assert.equal(await page.getByRole("button", { name: "표시된 서지 RIS" }).isDisabled(), true);
    await search.fill("");
    await page.getByText("서지 3개 중 3개 표시").waitFor();
    const malformed = page.locator(".resource-list > li").filter({ hasText: "잘못된 링크" });
    assert.equal(await malformed.getByRole("link").count(), 0);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), "360px 참고문헌 화면이 옆으로 넘친다");
    assert.deepEqual(errors, []);
  } finally {
    await page.close();
  }
  // 같은 연구 도구인 핵심어 색인도 기존 CI 브라우저 점검에서 검증한다.
  await termsSmoke(browser);
}

// 연결된 서비스에서 DB 및 공개 파일의 독립적인 장애와 복구를 확인한다.
export async function bibliographyRecoverySmoke(browser, base, reviewer) {
  const { page, calls } = await reviewer(browser, base, "light", {
    accountStatus: { role: "reviewer", admin: false, blocked: false, perms: ["resource"], name: "서지 시험" },
  });
  const work = { slug: "plato-crito", title_ko: "공개 크리톤", author: "Plato", author_ko: "플라톤", lang: "grc" };
  const publicList = {
    translations: [{ title: "공개 고전", translator: "시험 옮긴이" }],
    further: [{ cite: "기본 주석서", group: "주석서" }],
  };
  const databaseList = [
    { id: 1, title: "새 고전", author: "시험 옮긴이", kind: "translation", added_by: "u1", talk: [{ count: 0 }] },
    { id: 2, title: "새 연구", grp: "최근 연구", kind: "further", talk: [{ count: 0 }] },
  ];
  const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
  const fulfill = (route, body, status = 200) => route.fulfill({ status, contentType: "application/json", headers, body: JSON.stringify(body) });
  let databaseFailed = true, catalogFailed = true, fileFailed = false, fileReads = 0;

  await page.route(url => url.hostname === "sb.test" && url.pathname.endsWith("/works"), route =>
    catalogFailed ? fulfill(route, { message: "catalog unavailable" }, 500) : fulfill(route, [work]));
  await page.route(url => url.hostname === "sb.test" && url.pathname.endsWith("/resources"), route =>
    databaseFailed ? fulfill(route, { message: "resources unavailable" }, 500) : fulfill(route, databaseList));
  await page.route("**/data/index.json", route => fulfill(route, [work]));
  await page.route("**/data/reading/plato-crito.json", route => {
    fileReads++;
    return fileFailed ? fulfill(route, { message: "file unavailable" }, 503) : fulfill(route, publicList);
  });
  try {
    await page.setViewportSize({ width: 360, height: 700 });
    await page.goto(`${base}#/reading/plato-crito`);
    await page.waitForFunction(() => document.querySelector("#user-name")?.textContent === "서지 시험 님");
    await page.getByRole("heading", { name: "공개 크리톤 · 읽을거리" }).waitFor();
    await page.getByText(/기본 공개 서지\(읽기 전용\)를 표시합니다/).waitFor();
    await page.getByText("공개 고전", { exact: true }).waitFor();
    const search = page.getByRole("searchbox", { name: "참고문헌 검색" });
    const retry = page.getByRole("button", { name: "참고문헌 다시 불러오기" });
    assert.equal(await page.getByText("번역본 추가", { exact: true }).count(), 0);
    assert.equal(await page.getByRole("button", { name: "댓글", exact: true }).count(), 0);
    await search.fill("고전");
    await page.getByText("서지 2개 중 1개 표시").waitFor();

    // 양쪽 모두 조회할 수 없을 때 빈 등록 목록이라 단정하지 않는다.
    fileFailed = true;
    await retry.click();
    await page.getByText(/기본 공개 서지 파일을 불러오지 못했습니다/).waitFor();
    await page.getByText("현재 전체 서지 목록을 확인할 수 없습니다.").waitFor();
    assert.equal(await search.inputValue(), "고전");
    assert.equal(await page.getByText("아직 등록된 서지가 없습니다.").count(), 0);

    // DB가 복구되면 고친 제목 및 사용자 서지가 표시되고 정적 파일 실패와 독립적이다.
    databaseFailed = false;
    catalogFailed = false;
    const previousFileReads = fileReads;
    await retry.click();
    await page.getByRole("heading", { name: "고친 제목 · 읽을거리" }).waitFor();
    await page.getByText("서지 2개 중 1개 표시").waitFor();
    assert.equal(await search.inputValue(), "고전");
    assert.equal(await fileReads, previousFileReads);
    await page.getByText("새 고전", { exact: true }).waitFor();
    assert.equal(await page.locator(".resource-list > li:visible").count(), 1);
    assert.equal(await page.getByText("공개 고전", { exact: true }).count(), 0);
    await page.getByText("번역본 추가", { exact: true }).waitFor();
    assert.equal(await retry.count(), 0);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    assert.ok(!calls.some(([name]) => /^(add_resource|add_resource_comment|hide_resource|hide_resource_comment)$/.test(name)));
    assert.deepEqual(page.errors, []);
  } finally {
    await page.close();
  }
}
