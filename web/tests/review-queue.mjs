import assert from "node:assert/strict";
import { bulkEditorSmoke } from "./bulk-editor.mjs";
import { termCheckSmoke } from "./term-check.mjs";

export async function reviewQueueSmoke(browser, base, reviewer) {
  const { page } = await reviewer(browser, base, "light");
  const works = [
    { slug: "plato-crito", lang: "grc", title: "Crito", title_ko: "크리톤", author: "Plato", author_ko: "플라톤" },
    { slug: "plato-apologia-socratis", lang: "grc", title: "Apology", title_ko: "변명", author: "Plato", author_ko: "플라톤" },
  ];
  const row = (slug, ref, body, offset) => ({
    work_slug: slug, ref,
    rev: { body, created_at: new Date(Date.UTC(2026, 0, 1) + offset * 1000).toISOString(), is_ai: false, reviewed_at: null, author_name: "시험 연구자" },
  });
  // 전체 102건. 변명의 뒤쪽 수정은 처음 100건에 없으므로 서버에서 작품별 조회를 해야 한다.
  const rows = [
    row(works[1].slug, "17a#1", "가장 오래된 수정", 0),
    ...Array.from({ length: 100 }, (_, i) => row(works[0].slug, `${i + 1}#1`, `크리톤 수정 ${i + 1}`, i + 1)),
    row(works[1].slug, "18a#1", "대기열 뒤쪽 수정", 200),
  ];
  const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
  const fulfill = (route, payload, status = 200) => route.fulfill({ status, contentType: "application/json", headers, body: JSON.stringify(payload) });
  const requests = [];
  let fail = false;
  await page.route((url) => url.hostname === "sb.test" && url.pathname.endsWith("/works"), (route) => fulfill(route, works));
  await page.route((url) => url.hostname === "sb.test" && url.pathname.endsWith("/passages"), async (route) => {
    const params = new URL(route.request().url()).searchParams;
    requests.push({ order: params.get("order"), limit: params.get("limit"), work: params.get("work_slug") });
    if (fail) return fulfill(route, { message: "mock error" }, 500);
    const slug = params.get("work_slug")?.replace(/^eq\./, "");
    return fulfill(route, rows.filter((r) => !slug || r.work_slug === slug).slice(Number(params.get("offset"))).slice(0, Number(params.get("limit")) || rows.length));
  });
  try {
    await page.setViewportSize({ width: 360, height: 700 });
    await page.goto(`${base}#/review`);
    await page.getByText("가장 오래된 100건 표시 · 추가 대기 있음").waitFor();
    const queue = page.locator(".review-queue");
    assert.equal(await queue.locator(".recent > li").count(), 100);
    assert.match(await queue.locator(".recent > li").first().textContent(), /가장 오래된 수정/);
    assert.equal(await queue.getByText("대기열 뒤쪽 수정").count(), 0);
    assert.ok(requests.some((r) => r.order?.startsWith("rev(created_at).asc") && r.limit === "101" && !r.work),
      "DB 정렬이 시간순이어야 하며 101번째 항목으로 추가 대기를 확인해야 한다");
    await page.getByRole("button", { name: "다음 100건" }).click();
    await queue.getByText("대기열 뒤쪽 수정").waitFor();
    assert.equal(await queue.locator(".recent > li").count(), 2);
    await page.getByRole("button", { name: "이전 100건" }).click();
    await page.getByText("가장 오래된 100건 표시 · 추가 대기 있음").waitFor();
    await page.getByLabel("검토 대기 작품").selectOption(works[1].slug);
    await page.getByText("검토 대기 2건 표시").waitFor();
    await queue.getByText("대기열 뒤쪽 수정").waitFor();
    assert.ok(requests.some((r) => r.work === "eq.plato-apologia-socratis"));
    assert.equal(await queue.getByRole("link", { name: /18a/ }).getAttribute("href"), "#/w/plato-apologia-socratis/at/18a%231");
    await page.getByLabel("검토 대기열 정렬").selectOption("grouped");
    await queue.getByRole("heading", { name: /변명 · 2건/ }).waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), "360px 대기열 화면이 옆으로 넘친다");
    fail = true;
    await page.getByRole("button", { name: "새로고침" }).click();
    await page.getByText("검토 대기열을 불러오지 못했습니다. 새로고침해 주세요.").waitFor();
    await page.getByRole("heading", { name: "작품별 진행률" }).waitFor();
    fail = false;
    await page.getByRole("button", { name: "새로고침" }).click();
    await page.getByText("검토 대기 2건 표시").waitFor();
    assert.deepEqual(page.errors, []);
  } finally {
    await page.close();
  }
  await bulkEditorSmoke(browser);
  await termCheckSmoke(browser, base, reviewer);
}
