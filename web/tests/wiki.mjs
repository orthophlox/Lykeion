import assert from "node:assert/strict";

export async function wikiSmoke(browser, base, reviewer) {
  const { page } = await reviewer(browser, base, "light");
  const first = { slug: "soul", name: "영혼", terms: "ψυχή", latest: 1, version: 1, approved: 1, body: "첫판" };
  const versions = [first];
  const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
  const guest = await browser.newPage({ viewport: { width: 320, height: 700 } });
  let writes = 0;
  await guest.route("http://sb.test/**", route => {
    const name = new URL(route.request().url()).pathname.split("/").pop();
    if (name === "wiki_save") writes++;
    const rows = ["wiki_dictionary", "wiki_versions"].includes(name) ? [first] : [];
    return route.fulfill({ headers, contentType: "application/json", body: JSON.stringify(rows) });
  });
  try {
    await guest.goto(base + "#/concepts/soul");
    const open = guest.getByRole("button", { name: "문서 편집", exact: true });
    await open.click();
    const body = guest.getByLabel("본문", { exact: true });
    await body.fill("사전");
    await body.selectText();
    await guest.getByRole("button", { name: "굵게" }).click();
    assert.equal(await guest.locator(".wiki-form strong").textContent(), "사전");
    assert.equal(await guest.getByText("새 판 저장").count(), 0);
    await guest.locator(".wiki-form").evaluate(form => form.requestSubmit());
    await guest.getByRole("button", { name: "취소", exact: true }).click();
    await open.click();
    await guest.getByText("임시 글 불러오기", { exact: true }).click();
    assert.equal(await body.inputValue(), "**사전**");
    assert.equal(writes, 0);
  } finally { await guest.close(); }
  const notes = [{ id: 1, version: 1, body: "첫 토론", created_at: new Date().toISOString() }];
  let metadataReads = 0, oldReads = 0, postFails = true;
  let conflict = true, historyDown = true, talkDown = true;
  await page.route("http://sb.test/**/wiki_*", async route => {
    const name = new URL(route.request().url()).pathname.split("/").pop();
    const send = (data, status = 200) => route.fulfill({ status, headers, contentType: "application/json", body: JSON.stringify(data) });
    if (route.request().method() === "OPTIONS") return send({});
    if (name === "wiki_dictionary") return send([{ ...first, latest: versions.length },
      { ...first, slug: "mind", name: "정신", terms: "mind", body: "[[soul]]" }]);
    if (name === "wiki_notes") return talkDown ? send({ message: "unavailable" }, 400) : send(notes);
    if (name === "wiki_post") {
      const data = route.request().postDataJSON();
      if (postFails) {
        postFails = false;
        return send({ message: "unavailable" }, 400);
      }
      notes.unshift({ ...notes[0], id: notes.length + 1, parent_id: data.p_parent, body: data.p_body });
      return send(null);
    }
    if (name === "wiki_versions") {
      if (historyDown) return send({ message: "unavailable" }, 400);
      const params = new URL(route.request().url()).searchParams;
      if (params.get("select") !== "*") {
        metadataReads++;
        assert.equal(params.get("version"), "lte." + versions.length);
        assert.ok(!params.get("select").includes("body"));
        return send(versions.map(({ body, ...row }) => row));
      }
      assert.equal(params.get("limit"), "1");
      const version = params.get("version");
      if (version) oldReads++;
      return send(version ? versions.filter(v => version === "eq." + v.version) : versions.slice(0, 1));
    }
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
    await page.setViewportSize({ width: 320, height: 700 });
    await page.goto(base + "#/concepts/soul");
    await page.getByText(/수정 이력을 확인하지 못해/).waitFor();
    await page.getByText("첫판", { exact: true }).waitFor();
    assert.equal(await page.getByRole("button", { name: "최신 판 편집" }).count(), 0);
    historyDown = false;
    await page.getByRole("button", { name: "문서 다시 불러오기" }).click();
    await page.getByRole("button", { name: "최신 판 편집" }).click();
    const body = page.getByLabel("본문", { exact: true });
    assert.equal(await body.inputValue(), "첫판");
    const draft = "## 개념\n**영혼** <img src=x> [[soul|관련 문서]] [^1]\n[^1]: 출처";
    await body.fill(draft);
    const retryNotes = page.getByRole("button", { name: "토론 다시 불러오기" });
    await retryNotes.waitFor();
    assert.ok((await retryNotes.boundingBox()).height >= 44);
    talkDown = false;
    await retryNotes.click();
    await page.locator("article").filter({ hasText: "첫 토론" }).waitFor();
    assert.equal(await body.inputValue(), draft);
    assert.ok(await page.locator(".wiki").evaluate(el => el.scrollWidth <= el.clientWidth + 1));
    assert.equal(await page.locator(".wiki-form img").count(), 0);
    assert.equal(await page.locator(".wiki-form strong").textContent(), "영혼");
    const save = page.getByRole("button", { name: "새 판 저장" });
    await save.click();
    await page.getByText(/그 사이에 다른 사람이 고쳤습니다/).waitFor();
    assert.equal(await body.inputValue(), draft);
    // A second tab saves its draft while this editor remains open.
    const key = "wiki.draft.u1.soul";
    const other = JSON.stringify({ base: 1, body: "다른 탭" });
    await page.evaluate(([k, v]) => localStorage.setItem(k, v), [key, other]);
    await body.fill(draft + " ");
    await page.getByText(/자동 저장을 멈췄습니다/).waitFor();
    await body.fill(draft);
    await page.getByRole("button", { name: "임시 글 삭제" }).click();
    assert.equal(await page.evaluate(k => localStorage.getItem(k), key), other);
    await save.click();
    await body.waitFor({ state: "detached" });
    assert.equal(await page.evaluate(k => localStorage.getItem(k), key), other);
    await page.getByRole("button", { name: "최신 편집판" }).waitFor();
    await page.getByText("2판 · 검토 대기", {exact:true}).waitFor();
    await page.getByRole("button", { name: "승인판", exact:true }).click();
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
    assert.equal(metadataReads, 0);
    await page.getByText("편집 기여자", { exact: true }).click();
    await page.getByText(/편집 2회 · 승인된 판 0개/).waitFor();
    await page.getByText("수정 이력 · 3판").click();
    await page.getByText(/^2판 · 초기 수록/).click();
    await page.getByRole("button", { name: "최신 판과 비교" }).click();
    await page.getByText("2판 → 3판").waitFor();
    assert.equal(metadataReads, 1);
    assert.equal(oldReads, 1);
    await page.getByText(/개념 관계도 및 역링크/).click();
    const filter = page.getByLabel("관계 유형");
    await filter.selectOption("outgoing");
    await page.getByText("이 유형의 연결이 없습니다.").waitFor();
    await filter.selectOption("incoming");
    await page.getByRole("link", { name: "정신" }).waitFor();
    await page.getByText("답글 쓰기").click();
    await page.getByLabel("답글 내용").fill("새 답글");
    const comment = page.getByLabel("공개 토론 내용");
    await comment.fill("다른 입력란의 글");
    const sendReply = page.getByRole("button", { name: "현재 판에 답글 저장" });
    await sendReply.click();
    await page.locator("article form [role=status]").filter({ hasText: /실패|오류|unavailable/ }).waitFor();
    assert.equal(await page.getByLabel("답글 내용").inputValue(), "새 답글");
    await sendReply.click();
    await page.getByText(/다른 토론 글을 마친 뒤/).waitFor();
    await page.getByRole("button", { name: "토론 목록 새로고침" }).click();
    assert.equal(await comment.inputValue(), "다른 입력란의 글");
    await page.getByRole("button", { name: "현재 표시된 판에 공개 댓글 남기기" }).click();
    await page.locator("article li").filter({ hasText: "새 답글" }).waitFor();
    while (versions.length < 31) versions.unshift({ ...first, version: versions.length + 1 });
    await page.reload();
    await page.getByText("수정 이력 · 31판").click();
    const more = page.getByRole("button", { name: "이전 판 더 보기" });
    await more.waitFor();
    const oldest = page.getByText(/^1판 · 초기 수록/);
    assert.equal(await oldest.count(), 0);
    await more.click();
    await oldest.waitFor();
    assert.equal(await more.isVisible(), false);
    assert.equal(oldReads, 1);
    assert.deepEqual(page.errors, []);
  } finally { await page.close(); }
}
