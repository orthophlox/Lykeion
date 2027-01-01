import assert from "node:assert/strict";
import { paragraphGroups, paragraphLink, readingReference } from "../src/reading-position.js";

const rows = ["17a#1", "17a#2", "17b#1", "1094a1#1", "1094a5#1", "1094b1#2"].map(ref => ({ ref }));
assert.deepEqual(paragraphGroups(rows).map(g => [g.place, g.rows.map(r => r.ref)]), [
  ["17a", ["17a#1", "17a#2"]], ["17b", ["17b#1"]],
  ["1094a", ["1094a1#1", "1094a5#1"]], ["1094b", ["1094b1#2"]],
]);
assert.equal(paragraphLink("작품", "17a#2+1"), "#/read/%EC%9E%91%ED%92%88/at/17a%232%2B1");
assert.equal(paragraphLink("plato-crito"), "#/read/plato-crito");
console.log("PASS: paragraph groups preserve exact sentence and split identifiers");

const element = (ref, top, bottom, anchor = null) => ({
  dataset: { ref, ...(anchor ? { anchorRef: anchor } : {}) },
  classList: { contains: name => Boolean(anchor) && name === "target" },
  getBoundingClientRect: () => ({ top, bottom }),
});
const first = element("17a#1", -30, 70);
const target = element("17b#1", 70, 350, "17b#3");
const last = element("17c#1", 350, 700);
assert.equal(readingReference([first, target, last], 500), "17b#3");
assert.equal(readingReference([first, element("17b#1", 800, 1100, "17b#3")], 500), "17a#1");
assert.equal(readingReference([first, element("17b#1", 800, 1100, "17b#3")], 500, true), "17b#3");
assert.equal(readingReference([element("17a#1", -300, 10), last], 500), "17c#1");
assert.equal(readingReference([], 500), null);
console.log("PASS: current reading location preserves the exact active anchor and falls back to visible content");

export async function readingPositionSmoke(browser, base) {
  const page = await browser.newPage({ viewport: { width: 360, height: 700 } });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  const slug = "plato-apologia-socratis", ref = "21b#3";
  const rowHref = `#/w/${slug}/at/${encodeURIComponent(ref)}`;
  const flowHref = paragraphLink(slug, ref);
  const line = page.locator('article.target[data-ref="21b#3"]');
  const paragraph = page.locator('.flow > section.target[data-anchor-ref="21b#3"]');
  try {
    await page.goto(base + rowHref);
    await line.waitFor();
    await line.getByRole("button", { name: "이 줄의 도구" }).click();
    const flow = line.getByRole("link", { name: "문단 보기" });
    assert.equal(await flow.getAttribute("href"), flowHref);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    await flow.click();
    await paragraph.waitFor();
    assert.equal(await page.evaluate(() => location.hash), flowHref);
    assert.equal(await paragraph.getAttribute("data-ref"), "21b#1");
    assert.equal(await paragraph.getByRole("link", { name: "21b" }).getAttribute("href"), rowHref);
    assert.equal(await page.getByRole("link", { name: "← 줄(행) 단위" }).getAttribute("href"), rowHref);
    assert.ok(await paragraph.evaluate(el => document.activeElement === el));
    assert.ok(await page.evaluate(() => document.title.includes("21b")));

    await paragraph.getByRole("link", { name: "21b" }).click();
    await line.waitFor();
    assert.equal(await page.evaluate(() => location.hash), rowHref);
    // 상단 읽기 설정으로 전환해도 주소의 정확한 문장 번호를 유지한다.
    await page.click("#prefs-button");
    await page.getByRole("button", { name: "문단 단위", exact: true }).click();
    await paragraph.waitFor();
    assert.equal(await page.evaluate(() => location.hash), flowHref);
    await page.click("#prefs-button");
    await page.getByRole("button", { name: "줄(행) 단위", exact: true }).click();
    await line.waitFor();
    assert.equal(await page.evaluate(() => location.hash), rowHref);

    // 문단 안에서 계속 읽으면 기존의 읽던 자리 저장 형식에 실제 시작 줄을 남긴다.
    await page.goto(base + flowHref);
    await paragraph.waitFor();
    const later = await page.evaluate(() => {
      const sections = [...document.querySelectorAll(".flow > section[data-ref]")];
      const current = sections.findIndex(section => section.classList.contains("target"));
      const next = sections[current + 10];
      localStorage.removeItem("lyceum.place");
      next.scrollIntoView({ block: "start" });
      return next.dataset.ref;
    });
    await page.waitForFunction(expected => {
      const place = JSON.parse(localStorage.getItem("lyceum.place"));
      return place?.slug === "plato-apologia-socratis" && place?.ref === expected;
    }, later);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));

    await page.goto(base + "#/");
    await page.getByText("이 탭에서 읽은 작품 · 1편").click();
    const recent = page.locator("details").filter({ hasText: "이 탭의 읽기 목록 지우기" });
    assert.equal(await recent.locator("ol a").getAttribute("href"), paragraphLink(slug, later));
    await recent.locator("ol a").click();
    await page.locator(".flow > section.target").waitFor();
    assert.equal(await page.evaluate(() => location.hash), paragraphLink(slug, later));

    // 존재하지 않는 정확한 문장 식별자로는 다른 문단을 선택하지 않는다.
    await page.goto(base + paragraphLink(slug, "21b#99999"));
    await page.getByText("21b#99999 줄을 찾지 못했습니다.").waitFor();
    assert.equal(await page.locator(".flow > section.target").count(), 0);
    await page.goto(base + paragraphLink(slug));
    await page.locator(".flow > section").first().waitFor();
    assert.equal(await page.locator(".flow > section.target").count(), 0);
    await page.setViewportSize({ width: 320, height: 680 });
    await page.goto(base + rowHref);
    await line.waitFor();
    const bar = page.locator(".reader-bar");
    await bar.getByText("집중 읽기").click();
    await paragraph.waitFor();
    await bar.getByText("개념 찾기").click();
    await page.getByLabel("본문 개념 검색").fill("ψυχη");
    await page.locator('.reader-dict details[open] a[href="#/concepts/soul"]').first().waitFor();
    await page.keyboard.press("Escape");
    assert.equal(await page.evaluate(() => location.hash), flowHref);
    await bar.getByText("설정", { exact: true }).click();
    await page.locator('input[name="measure"][value="narrow"]').check();
    await page.keyboard.press("Escape");
    assert.equal(await page.locator("html").getAttribute("data-measure"), "narrow");
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.goto(base + "#/search/" + encodeURIComponent("플라톤") + "//catalog");
    const catalog = page.getByRole("region", { name: "저자·작품" });
    await catalog.locator('a[href="#/author/plato"]').waitFor();
    await catalog.locator('a[href^="#/work/"]').first().waitFor();
    assert.deepEqual(errors, []);
  } finally {
    await page.close();
  }
}
