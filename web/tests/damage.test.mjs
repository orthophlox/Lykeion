import assert from "node:assert/strict";
import { test } from "node:test";
import { damagedList } from "../scripts/damaged.mjs";
import { damageKinds } from "../src/damage.js";

test("손상 표시를 가린다", () => {
  assert.deepEqual(damageKinds("τῆς † ψυχικῆς", "grc"), ["corrupt"]);
  assert.deepEqual(damageKinds("σφόδρα * * καὶ", "grc"), ["gap"]);
  assert.deepEqual(damageKinds("Δεξίππου nλατωνικοῦ", "grc"), ["garbled"]);
  assert.deepEqual(damageKinds("ὁ λόγος", "grc", "원문이 크게 깨진 곳"), ["note"]);
  assert.deepEqual(damageKinds("ὁ λόγος", "grc", "원문 τὸ ὅδιον은 τὸ ὅσιον의 오류로 읽었다."), ["note"]);
});

test("멀쩡한 줄은 잡지 않는다", () => {
  assert.deepEqual(damageKinds("μῆνιν ἄειδε 〈θεά〉 [Πηληϊάδεω]", "grc"), []);
  assert.deepEqual(damageKinds("cogito, ergo sum 2", "lat"), []);
  assert.deepEqual(damageKinds("ὁ λόγος", "grc", "γάρ는 이유로 옮김"), []);
});

test("목록은 작품별 줄을 담는다", () => {
  const works = damagedList();
  assert.ok(works.length > 0);
  assert.ok(works.every((w) => w.rows.every(([ref, kinds, text]) => ref && kinds.length && text)));
});
