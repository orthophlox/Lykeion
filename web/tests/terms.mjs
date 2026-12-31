import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { indexedWorks, loadIndexedWorks } from "../src/term-results.js";

const checks = [];
const test = (name, check) => checks.push({ name, check });
const occurrences = [["a", "1a#1"], ["b", "1a#1"], ["a", "1a#2"], ["missing", "9"]];
const works = [{ slug: "a", title_ko: "첫 작품", author_ko: "저자" }, { slug: "b", title: "Second" }];

test("indexed counts distinguish works with overlapping passage identifiers", () => {
  assert.deepEqual(indexedWorks(occurrences, works), [
    { slug: "a", count: 2, title: "첫 작품", author: "저자" },
    { slug: "b", count: 1, title: "Second", author: "" },
    { slug: "missing", count: 1, title: "missing", author: "" },
  ]);
});

test("a failed work does not discard other work data or merge equal passage identifiers", async () => {
  const reads = [];
  const results = await loadIndexedWorks(["a", "b", "a", "missing"], async slug => {
    reads.push(slug);
    if (slug === "missing") throw Error("unavailable");
    return { work: { slug }, rows: [{ ref: "1a#1", text: slug, rev: { body: `번역 ${slug}` } }] };
  });
  assert.deepEqual(reads, ["a", "b", "missing"]);
  assert.equal(results.get("a").rows.get("1a#1").text, "a");
  assert.equal(results.get("b").rows.get("1a#1").rev.body, "번역 b");
  assert.equal(results.get("missing").failed, true);
  assert.equal(results.get("a").rows.get("1a#2"), undefined);
});

test("loading is bounded and preserves input order", async () => {
  let pending = 0, max = 0;
  const slugs = Array.from({ length: 15 }, (_, i) => String(i));
  const result = await loadIndexedWorks(slugs, async slug => {
    pending++;
    max = Math.max(max, pending);
    await new Promise(resolve => setImmediate(resolve));
    pending--;
    return { work: { slug }, rows: [] };
  });
  assert.ok(max <= 6);
  assert.deepEqual([...result.keys()], slugs);
});

for (const { name, check } of checks) {
  await check();
  console.log("PASS:", name);
}


const modules = Object.fromEntries(await Promise.all(
  ["terms.js", "term-results.js", "dom.js", "search.js", "original-index.js"].map(async name =>
    [name, await readFile(new URL("../src/" + name, import.meta.url), "utf8")])
));
modules["dictionary.js"] = "export const lookup = async () => [];";
modules["data.js"] = `
export const editedForSearch = () => new Set();
const works = [
  { slug: "a", title_ko: "시험 작품 갑", author_ko: "연구자 갑", lang: "grc" },
  { slug: "b", title_ko: "시험 작품 을", author_ko: "연구자 을", lang: "grc" },
  { slug: "c", title_ko: "라틴 작품", lang: "lat" },
];
window.reads = {};
window.failB = true;
export const listWorks = async () => works;
export const concordance = async lang => {
  if (lang === "lat") throw Error("index unavailable");
  return { "λόγος": { total: 130, rows: [["a", "1a#1"], ["b", "1a#1"], ["a", "1a#2"]] } };
};
export const allRows = async slug => {
  window.reads[slug] = (window.reads[slug] ?? 0) + 1;
  if (slug === "b" && window.failB) throw Error("work unavailable");
  return { work: works.find(w => w.slug === slug), rows: [{ ref: "1a#1", text: "원문 " + slug, rev: { body: "번역 " + slug } }] };
};
export const searchTranslations = async () => [];
`;

export async function termsSmoke(browser) {
  const page = await browser.newPage({ viewport: { width: 360, height: 700 } });
  try {
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.route("http://terms.test/**", async route => {
      const path = new URL(route.request().url()).pathname.slice(1);
      if (Object.hasOwn(modules, path)) return route.fulfill({ contentType: "text/javascript", body: modules[path] });
      return route.fulfill({ contentType: "text/html", body: `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width">
        <body><script type="module">
        import { concordanceSection } from "./terms.js";
        document.body.append(...(await concordanceSection(location.search.includes("missing") ? "없는표제어" : "λογος")).flat().filter(Boolean));
        </script></body>` });
    });

    await page.goto("http://terms.test/");
    await page.getByRole("heading", { name: "λόγος" }).waitFor();
    await page.getByText("시대·저자별 번역어 비교").click();
    await page.getByLabel("비교할 번역어").fill("번역, 없음");
    await page.getByRole("button", { name: "번역어 비교" }).click();
    await page.getByText("번역 · 1줄").waitFor();
    await page.getByText("시대·저자별 번역어 비교").click();
    const select = page.getByRole("combobox", { name: "핵심어 작품" });
    const table = page.getByRole("table", { name: "핵심어 용례" });
    const rows = table.locator("tbody tr");
    const status = page.getByRole("status");
    const retry = page.getByRole("button", { name: "불러오지 못한 작품 다시 읽기" });
    await page.getByText("작품 필터는 색인에 제공된 용례에만 적용됩니다.").waitFor();
    await page.getByText(/언어별 핵심어 색인 1개를 불러오지 못했습니다/).waitFor();
    assert.equal(await rows.count(), 3);
    assert.match(await status.textContent(), /3곳 중 3곳 표시.*1개 작품 조회 실패.*1곳의 줄 번호/);
    assert.equal(await table.getByRole("link", { name: "시험 작품 갑 · 1a#1" }).getAttribute("href"), "#/w/a/at/1a%231");
    assert.equal(await table.getByRole("link", { name: "시험 작품 을 · 1a#1" }).getAttribute("href"), "#/w/b/at/1a%231");
    await table.getByText("현재 본문에 이 줄 번호가 없습니다.").waitFor();
    await table.getByText("작품 자료를 불러오지 못했습니다.").waitFor();
    assert.deepEqual(await page.evaluate(() => window.reads), { a: 1, b: 1 });

    await select.selectOption("b");
    assert.equal(await rows.count(), 1);
    assert.match(await status.textContent(), /3곳 중 1곳 표시/);
    await page.evaluate(() => { window.failB = false; });
    await retry.click();
    await table.getByText("번역 b").waitFor();
    assert.equal(await select.inputValue(), "b");
    assert.equal(await retry.isVisible(), false);
    assert.deepEqual(await page.evaluate(() => window.reads), { a: 1, b: 2 });

    const reset = page.getByRole("button", { name: "필터 초기화" });
    await reset.click();
    assert.equal(await rows.count(), 3);
    assert.ok(await select.evaluate(el => document.activeElement === el));
    assert.ok(await reset.isDisabled());
    assert.match(await status.textContent(), /3곳 중 3곳 표시.*1곳의 줄 번호/);

    // 일부 언어 색인이 실패한 상태에서 전체 색인에 표제어가 없다고 오인시키지 않는다.
    await page.goto("http://terms.test/?missing");
    await page.getByText("읽을 수 있는 색인에서 이 표제어를 찾지 못했습니다.").waitFor();
    assert.equal(await table.count(), 0);
    assert.deepEqual(errors, []);
    console.log("TERMS BROWSER TEST PASSED");
  } finally {
    await page.close();
  }
}
