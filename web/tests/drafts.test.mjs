import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { dropDraft, readDraft, writeDraft } from "../src/drafts.js";
import { state } from "../src/state.js";

const first = { body: "번역", notes: "주석", comment: "이유", base: 7 };
let restoreStorage;
beforeEach(() => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  const storage = new Map();
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
    getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: key => storage.delete(key),
  } });
  restoreStorage = () => {
    if (previous) Object.defineProperty(globalThis, "localStorage", previous);
    else delete globalThis.localStorage;
  };
  state.user = { id: "old-user" };
});
afterEach(() => { state.user = null; restoreStorage(); });

test("old account's save never deletes the current account's draft", () => {
  writeDraft(1, first);
  state.user = { id: "new-user" };
  const next = { ...first, body: "다른 계정 임시 번역" };
  writeDraft(1, next);
  dropDraft(1, "old-user", first);
  assert.deepEqual(readDraft(1), next);
  assert.equal(readDraft(1, "old-user"), null);
});

test("successful save does not delete a newer draft written in another tab", () => {
  writeDraft(1, first);
  const next = { ...first, notes: "다른 탭에서 작성한 주석" };
  writeDraft(1, next);
  dropDraft(1, "old-user", first);
  assert.deepEqual(readDraft(1), next);
  dropDraft(1, "old-user", next);
  assert.equal(readDraft(1), null);
});

test("unavailable browser storage does not throw during read, write or removal", () => {
  Object.defineProperty(globalThis, "localStorage", { configurable: true, get() { throw Error("storage unavailable"); } });
  assert.equal(readDraft(1), null);
  assert.doesNotThrow(() => writeDraft(1, first));
  assert.doesNotThrow(() => dropDraft(1));
  assert.doesNotThrow(() => dropDraft(1, "old-user", first));
});

test("signed-out defaults never read or write an anonymous draft", () => {
  state.user = null;
  writeDraft(1, first);
  assert.equal(localStorage.getItem("lyceum.draft.undefined.1"), null);
  assert.equal(readDraft(1), null);
  localStorage.setItem("lyceum.draft.undefined.1", JSON.stringify(first));
  dropDraft(1);
  assert.equal(readDraft(1), null);
  assert.ok(localStorage.getItem("lyceum.draft.undefined.1"));
});
