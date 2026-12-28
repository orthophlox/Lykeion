import assert from "node:assert/strict";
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
    await search.fill("etude λογος");
    await page.getByRole("link", { name: "example.org" }).waitFor();
    assert.equal(await page.locator(".resource-list > li:visible").count(), 1);
    await search.fill("없는 검색어");
    await page.getByText("검색 조건에 맞는 서지가 없습니다.").waitFor();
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
