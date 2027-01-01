import assert from "node:assert/strict";
import test from "node:test";
import { citation, revisionLink, validRevisionId } from "../src/revision-citation.js";

const base = "https://exarchivo.com/#/w/plato-apologia-socratis";
const work = { slug: "plato-apologia-socratis", author_ko: "플라톤", title_ko: "소크라테스의 변론" };
const passage = { ref: "17a#2+1", text: "Ἀθηναῖοι", rev: { id: 121, author_name: "홍길동", body: "아테네인 여러분" } };

test("번역판 인용은 정확한 문장과 판 번호를 공유 주소에 보존한다", () => {
  const link = revisionLink(work.slug, passage.ref, passage.rev);
  assert.equal(link, "#/revision/plato-apologia-socratis/17a%232%2B1/121");
  assert.equal(citation(work, passage, base), [
    "플라톤, 『소크라테스의 변론』 17a",
    "Ἀθηναῖοι",
    "아테네인 여러분 (번역: 홍길동, Ex ArchivO, CC BY-SA 4.0)",
    `https://exarchivo.com/${link}`,
  ].join("\n"));
});

test("숨긴 판은 인용하지 않고, 식별자가 없는 정적 초벌은 본문 주소를 쓴다", () => {
  const hidden = { ...passage.rev, hidden_at: "2026-12-29T00:00:00Z" };
  assert.equal(revisionLink(work.slug, passage.ref, hidden), null);
  assert.doesNotMatch(citation(work, { ...passage, rev: hidden }, base), /아테네인 여러분/);
  const draft = { body: "정적 번역", is_ai: true };
  const quote = citation(work, { ...passage, rev: draft }, base);
  assert.match(quote, /정적 번역/);
  assert.ok(quote.endsWith("https://exarchivo.com/#/w/plato-apologia-socratis/at/17a%232%2B1"));
});

test("판 ID는 양의 PostgreSQL bigint 범위만 받으며 숫자 반올림을 피한다", () => {
  for (const id of [0, "01", "1.2", "12%2F13", "-5", "9223372036854775808", Number.MAX_SAFE_INTEGER + 1]) {
    assert.equal(validRevisionId(id), false, String(id));
  }
  for (const id of [12, "9007199254740993", "9223372036854775807"]) assert.equal(validRevisionId(id), true, String(id));
});

test("a saved source remains paired with its translation after an edit", () => {
  const value = citation(work, {...passage,text:"새 본문",rev:{...passage.rev,source_at_save:{text:"옛 본문"}}}, "https://exarchivo.com/");
  assert.match(value,/옛 본문/);
  assert.doesNotMatch(value,/새 본문/);
});
