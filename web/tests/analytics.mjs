// Run after a build with test IDs. Intercept all traffic, including the Google tag.
import { chromium } from "playwright";
import assert from "node:assert/strict";

const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(6000);
  let loads = 0;
  await page.route("**/*", async route => {
    const url = new URL(route.request().url());
    if (url.hostname === "www.googletagmanager.com") {
      loads++;
      return route.fulfill({ contentType: "application/javascript", body: "/* mock */" });
    }
    if (url.origin !== "https://exarchivo.com") return route.abort();
    const path = url.pathname === "/" ? "/index.html" : url.pathname;
    try { await route.fulfill({ path: "dist" + path }); }
    catch { await route.fulfill({status:404,body:""}); }
  });
  await page.goto("https://exarchivo.com/?secret=hidden#/");
  assert.ok(await page.locator('meta[name="google-site-verification"]').count());
  assert.equal(loads,0);
  const click = name => page.getByRole("button", {name,exact:true}).click();
  await click("거부");
  await page.reload();
  assert.equal(loads,0);
  await click("방문 통계 설정 · 꺼짐");
  await click("동의");
  const frame = page.frameLocator('iframe[title="방문 통계"]');
  await frame.locator("script[src*=googletagmanager]").waitFor({state:"attached"});
  await page.waitForLoadState("networkidle");
  assert.equal(loads,1);
  await page.goto("https://exarchivo.com/?secret=hidden#/search/privateword");
  await page.waitForLoadState("networkidle");
  await page.frames().find(f=>f.url().endsWith("/stats.html")).waitForFunction(() => window.dataLayer.filter(a=>a[1] === "page_view").length >= 2);
  const events = await page.frames().find(f=>f.url().endsWith("/stats.html")).evaluate(() =>
    window.dataLayer.filter(args => args[1] === "page_view").map(args=>args[2]));
  assert.deepEqual(events.map(e=>e.page_location),["https://exarchivo.com/","https://exarchivo.com/search"]);
  assert.doesNotMatch(JSON.stringify(events),/hidden|privateword/);
  await click("방문 통계 설정 · 동의");
  await click("거부");
  assert.equal(await page.locator('iframe[title="방문 통계"]').count(),0);
  console.log("GA consent, withdrawal and sanitized views passed");
} finally { await browser.close(); }
