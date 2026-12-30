import assert from "node:assert/strict";

export async function wikiSmoke(browser, base, reviewer) {
  const { page } = await reviewer(browser, base, "light");
  const first = { slug: "soul", name: "영혼", terms: "ψυχή", latest: 1, version: 1, approved: 1, body: "첫판" };
  const versions = [first];
  const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
  let conflict = true;
  await page.route("http://sb.test/**/wiki_*", async route => {
    const name = new URL(route.request().url()).pathname.split("/").pop();
    const send = (data, status = 200) => route.fulfill({ status, headers, contentType: "application/json", body: JSON.stringify(data) });
    if (route.request().method() === "OPTIONS") return send({});
    if (name === "wiki_dictionary") return send([{ ...first, latest: versions.length }]);
    if (name === "wiki_versions") return send(versions);
    if (name === "wiki_save") {
      const data = route.request().postDataJSON();
      assert.equal(data.p_base, versions.length);
      if (conflict) { conflict = false; return send({ message: "conflict" }, 409); }
      versions.unshift({ ...first, version: versions.length + 1, body: data.p_body, author_id: "u1" });
      return send(versions.length);
    }
    return send([]);
  });
  try {
    await page.goto(base + "#/concepts/soul");
    await page.getByRole("button", { name: "최신 판 편집" }).click();
    const body = page.getByLabel("본문", { exact: true });
    const draft = "## 개념\n**영혼** <img src=x> [[soul|관련 문서]] [^1]\n[^1]: 출처";
    await body.fill(draft);
    assert.equal(await page.locator(".wiki-form img").count(), 0);
    assert.equal(await page.locator(".wiki-form strong").textContent(), "영혼");
    const save = page.getByRole("button", { name: "새 판 저장" });
    await save.click();
    await page.getByText(/그 사이에 다른 사람이 고쳤습니다/).waitFor();
    assert.equal(await body.inputValue(), draft);
    await save.click();
    await page.getByRole("button", { name: "최신 편집판" }).waitFor();
    await page.getByText("첫판", { exact: true }).first().waitFor();
    await page.getByRole("button", { name: "최신 편집판" }).click();
    await page.getByRole("link", { name: "관련 문서" }).waitFor();
    assert.equal(await page.getByRole("button", { name: "이 판 승인" }).count(), 0);
    await page.getByText("문단별 편집", { exact: true }).click();
    await page.getByRole("button", { name: "이 문단 편집" }).nth(1).click();
    assert.equal(await body.inputValue(), draft.split("\n")[1]);
    await body.fill("바뀐 본문");
    await save.click();
    await body.waitFor({ state: "detached" });
    assert.equal(versions[0].body, "## 개념\n바뀐 본문\n[^1]: 출처");
    assert.deepEqual(page.errors, []);
  } finally { await page.close(); }
}
