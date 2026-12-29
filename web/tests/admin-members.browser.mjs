import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";

const modules = Object.fromEntries(await Promise.all(["admin-members.js", "dom.js", "state.js"].map(async (name) =>
  [name, await readFile(new URL("../src/" + name, import.meta.url), "utf8")])));
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 360, height: 700 } });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("http://member.test/**", async (route) => {
    const path = new URL(route.request().url()).pathname.slice(1);
    if (Object.hasOwn(modules, path)) {
      return route.fulfill({ contentType: "text/javascript", body: modules[path] });
    }
    return route.fulfill({ contentType: "text/html", body: `<!doctype html><meta charset="utf-8">
      <script type="module">
      import { memberDirectory } from "./admin-members.js";
      import { h } from "./dom.js";
      const members = [
        { id: "m1", display_name: "연구자 김", email: "kim@example.test", role: "pending" },
        { id: "m2", display_name: "연구자 이", role: "editor" },
        { id: "m3", display_name: "관리자", role: "reviewer", is_admin: true }
      ];
      document.body.append(memberDirectory(members, m => h("li", {}, m.display_name)));
      </script><body></body>` });
  });
  await page.goto("http://member.test/");
  const search = page.getByRole("searchbox", { name: "회원 검색" });
  const filter = page.getByRole("combobox", { name: "회원 역할 필터" });
  const status = page.getByRole("status");
  await status.waitFor();
  assert.equal(await status.textContent(), "전체 3명 중 3명");
  await search.fill("KIM@EXAMPLE");
  assert.equal(await status.textContent(), "전체 3명 중 1명");
  assert.deepEqual(await page.locator("li").allTextContents(), ["연구자 김"]);
  await filter.selectOption("editor");
  assert.equal(await status.textContent(), "전체 3명 중 0명");
  await page.getByText("검색 조건에 맞는 회원이 없습니다.").waitFor();
  await page.getByRole("button", { name: "필터 초기화" }).click();
  assert.equal(await search.inputValue(), "");
  assert.equal(await filter.inputValue(), "");
  assert.equal(await status.textContent(), "전체 3명 중 3명");
  assert.ok(await search.evaluate(el => document.activeElement === el));
  assert.deepEqual(errors, []);
  console.log("ADMIN MEMBER DIRECTORY BROWSER TEST PASSED");
} finally {
  await browser.close();
}
