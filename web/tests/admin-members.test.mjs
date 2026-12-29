import test from "node:test";
import assert from "node:assert/strict";
import { filterMembers, memberGroup } from "../src/admin-members.js";
import { accountRoleLabel, accountStatusNotice, can, DEFAULT_ROLE_NAMES, normalizeRoleNames, state } from "../src/state.js";

const members = [
  { id: "user-1", display_name: "연구자 김", email: "Kim@Example.test", role: "pending" },
  { id: "user-2", display_name: "연구자 이", email: null, role: "editor" },
  { id: "user-3", display_name: "Reviewer", role: "reviewer" },
  { id: "user-4", display_name: "Admin", role: "reviewer", is_admin: true },
  { id: "user-5", display_name: "Blocked", role: "reviewer", is_admin: true, is_blocked: true },
];
const ids = (rows) => rows.map((m) => m.id);

test("empty search preserves original membership and order", () => {
  assert.deepEqual(filterMembers(members), members);
  assert.deepEqual(filterMembers(members, "  "), members);
});
test("matches Korean names, case-insensitive email and member ID", () => {
  assert.deepEqual(ids(filterMembers(members, "연구자 김")), ["user-1"]);
  assert.deepEqual(ids(filterMembers(members, "KIM@EXAMPLE")), ["user-1"]);
  assert.deepEqual(ids(filterMembers(members, "USER-2")), ["user-2"]);
  assert.deepEqual(ids(filterMembers(members, "김 example")), ["user-1"]);
  assert.deepEqual(ids(filterMembers(members, "없는 회원")), []);
});
test("role filters preserve blocked and administrator precedence", () => {
  assert.deepEqual(members.map(memberGroup), ["pending", "editor", "reviewer", "admin", "blocked"]);
  assert.deepEqual(ids(filterMembers(members, "", "reviewer")), ["user-3"]);
  assert.deepEqual(ids(filterMembers(members, "", "admin")), ["user-4"]);
  assert.deepEqual(ids(filterMembers(members, "", "blocked")), ["user-5"]);
  assert.deepEqual(ids(filterMembers(members, "연구자", "editor")), ["user-2"]);
  assert.deepEqual(ids(filterMembers(members, "연구자", "admin")), []);
});
test("handles missing email and Unicode normalization without altering data", () => {
  assert.deepEqual(ids(filterMembers(members, "Ｒｅｖｉｅｗｅｒ")), ["user-3"]);
  assert.equal(members[0].email, "Kim@Example.test");
});

test("superadmin and IT administrator are separate from contributor roles", () => {
  assert.equal(memberGroup({ role: "pending", is_admin: true, is_superadmin: true }), "superadmin");
  assert.equal(memberGroup({ role: "pending", is_it_admin: true }), "it_admin");
  assert.equal(memberGroup({ role: "pending", is_it_admin: true, is_blocked: true }), "blocked");
});

test("account display distinguishes all operating and editorial roles", () => {
  assert.equal(accountRoleLabel({ role: "pending", admin: true, superadmin: true, itAdmin: true }), "수퍼어드민");
  assert.equal(accountRoleLabel({ role: "reviewer", admin: true }), "관리자");
  assert.equal(accountRoleLabel({ role: "reviewer", admin: true, itAdmin: true }), "관리자 · IT 관리자");
  assert.equal(accountRoleLabel({ role: "pending", itAdmin: true }), "IT 관리자");
  assert.equal(accountRoleLabel({ role: "editor", itAdmin: true }), "IT 관리자 · 기여자");
  assert.equal(accountRoleLabel({ role: "reviewer", itAdmin: true }), "IT 관리자 · 검토자");
  assert.equal(accountRoleLabel({ role: "reviewer" }), "검토자");
  assert.equal(accountRoleLabel({ role: "editor" }), "기여자");
  assert.equal(accountRoleLabel({ role: "pending" }), "승인 대기 (읽기)");
  assert.equal(accountRoleLabel({ role: "unknown" }), "역할 정보 없음");
  assert.equal(accountRoleLabel({ blocked: true, role: "reviewer", superadmin: true, admin: true, itAdmin: true }), "수정 제한");
});

test("account notice does not confuse IT-only access with editorial approval", () => {
  assert.equal(accountStatusNotice({ role: "pending" }), "승인 대기 중입니다. 지금은 원문과 번역을 읽을 수 있습니다. 관리자가 승인하면 번역을 수정하고 주석을 남길 수 있습니다.");
  assert.equal(accountStatusNotice({ role: "pending", itAdmin: true }), "IT 관리자 계정입니다. 번역 기여는 별도의 승인이 필요합니다.");
  for (const account of [
    { role: "pending", admin: true },
    { role: "pending", superadmin: true, admin: true, itAdmin: true },
    { role: "reviewer", itAdmin: true },
    { role: "editor" },
  ]) assert.equal(accountStatusNotice(account), null);
  assert.equal(accountStatusNotice({ role: "pending", blocked: true, itAdmin: true }), "이 계정은 수정이 제한되어 있습니다.");
});
test("role names are display settings and preserve the underlying authorization", () => {
  const before = { roleNames: state.roleNames, role: state.role, perms: state.perms };
  try {
    Object.assign(state, { role: "editor", perms: ["edit"], roleNames: normalizeRoleNames({
      editor: " 번역 위원 ", superadmin: "\u202eA", admin: " ".repeat(31), unexpected: "unknown",
    }) });
    assert.equal(accountRoleLabel(state), "번역 위원");
    assert.equal(accountRoleLabel({ role: "editor", itAdmin: true }), "IT 관리자 · 번역 위원");
    assert.equal(accountRoleLabel({ superadmin: true }), DEFAULT_ROLE_NAMES.superadmin);
    assert.equal(state.role, "editor");
    assert.equal(can("edit"), true);
    assert.equal(can("review"), false);
    assert.equal(Object.hasOwn(state.roleNames, "unexpected"), false);
  } finally {
    Object.assign(state, before);
  }
});
