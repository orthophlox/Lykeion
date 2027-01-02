import { dataManager } from "./personal-hub.js";
import { dashboard } from "./personal.js";
import { assignments } from "./assignments.js";
// 마이페이지: 내 계정 정보, 표시 이름 바꾸기, 내 기록으로 가는 길.
import { renderAuth } from "./auth.js";
import { db, deleteAccount, myLines, setDisplayName } from "./data.js";
import { h } from "./dom.js";
import { explain } from "./messages.js";
import { accountRoleLabel, displayName, state, when } from "./state.js";

function nameForm() {
  const input = h("input", { required: true, minlength: 2, maxlength: 30, "aria-label": "표시 이름" });
  input.value = displayName();
  const submit = h("button", { type: "submit" }, "이름 바꾸기");
  const result = h("p", { class: "notes", role: "status" });
  return h("form", {
    onsubmit: async (event) => {
      event.preventDefault();
      submit.disabled = true;
      try {
        state.name = await setDisplayName(input.value);
        input.value = state.name;
        renderAuth();
        result.textContent = "바꿨습니다.";
      } catch (error) {
        // 함수가 없으면 schema.sql을 다시 실행하지 않은 DB다.
        result.textContent = error.message.includes("set_display_name")
          ? "아직 이 기능을 쓸 수 없습니다. 관리자가 DB를 업데이트해야 합니다."
          : explain(error, "바꾸지 못했습니다");
      }
      submit.disabled = false;
    },
  }, h("div", { class: "inline" }, input, submit), result);
}

function sessions() {
  const status = h("p", { role: "status" });
  const end = (scope, label) => h("button", { type: "button", onclick: async (event) => {
    if (!confirm(label + "를 진행할까요?")) return;
    const button = event.currentTarget;
    button.disabled = true;
    try {
      const { error } = await db.auth.signOut({ scope });
      if (error) throw error;
      status.textContent = "세션 갱신을 중단했습니다. 발급된 접근 토큰은 만료 시까지 유효합니다.";
    } catch { status.textContent = "로그아웃에 실패했습니다. 다시 시도하세요."; }
    finally { button.disabled = false; }
  } }, label);
  return h("details", {}, h("summary", {}, "로그인 세션 관리"),
    h("p", {}, "저장하지 않은 작업을 먼저 확인하세요. 기존 접근 토큰은 만료 시까지 유효합니다."),
    end("others", "다른 기기 로그아웃"), end("global", "모든 기기 로그아웃"), status);
}

function clearPrivateCopies(owner) {
  const keys = ["exarchivo.positions.", "lykeion.notes.v1.", "exarchivo.connections.", "exarchivo.base.v2.notes.",
    "exarchivo.base.v2.connections.", "exarchivo.snapshot.", "lyceum.place.", "lyceum.seen."];
  for (const prefix of keys) localStorage.removeItem(prefix + owner);
  for (const key of Object.keys(localStorage)) {
    if (["lyceum.draft.", "wiki.draft."].some(prefix => key.startsWith(prefix + owner + "."))) localStorage.removeItem(key);
  }
  sessionStorage.removeItem("lykeion.search.v1." + owner);
  sessionStorage.removeItem("exarchivo.recent.v1." + owner);
}

function leave() {
  const owner = state.user.id;
  const clean = h("input",{type:"checkbox"});
  const result = h("p", { class: "notes", role: "status" });
  return h("details", {}, h("summary", {}, "탈퇴하기"),
    h("p", {}, "로그인 계정과 이메일, 책갈피를 지우고 이름을 \"탈퇴한 사용자\"로 바꿉니다. 함께 만든 번역과 댓글은 남으며, 되돌릴 수 없습니다. 이미 만든 백업의 과거 기록에는 옛 이름이 남을 수 있습니다."),
    h("label",{},clean," 탈퇴가 완료되면 이 브라우저의 내 연구 기록·연결·임시 글·읽기 위치도 삭제합니다. 필요하면 먼저 백업하세요."),
    h("button", { type: "button", class: "danger", onclick: async () => {
      if (prompt("탈퇴하려면 '탈퇴'라고 적으세요.")?.trim() !== "탈퇴") return;
      try {
        if (owner !== state.user?.id) throw Error("계정이 바뀌었습니다.");
        const erase = clean.checked;
        await deleteAccount();
        if (erase) {
          try { clearPrivateCopies(owner); }
          catch { alert("탈퇴했지만 기기 기록을 모두 지우지 못했습니다. 사이트 데이터를 확인하세요."); }
        }
        await db.auth.signOut({ scope: "local" }); // 계정이 이미 없으므로 이 브라우저의 로그인만 지운다
        location.hash = "#/";
        alert("탈퇴했습니다.");
      } catch (error) {
        result.textContent = explain(error, "탈퇴하지 못했습니다");
      }
    } }, "탈퇴"), result);
}

export async function meView() {
  if (!db || !state.user) return [h("h1", {}, "마이페이지"), h("p", {}, "로그인하면 볼 수 있습니다.")];
  const lines = await myLines();
  const count = (key) => lines.filter((l) => l.state === key).length;
  const row = (label, value) => value && [h("dt", {}, label), h("dd", {}, value)];
  return [h("h1", {}, "마이페이지"),
    h("h2", {}, "표시 이름"),
    h("p", { class: "lead" }, "번역 이력과 댓글에 모두에게 보이는 이름입니다. 바꾸면 이전에 쓴 글에도 새 이름이 보입니다."),
    nameForm(),
    h("h2", {}, "계정"),
    h("dl", { class: "account" },
      row("이메일", state.user.email && `${state.user.email} (다른 이용자에게는 보이지 않습니다)`),
      row("역할", accountRoleLabel(state)),
      row("가입", when(state.since)),
      !state.admin && state.role === "editor" && state.need > 0
        && row("검토자 승격", `검토를 통과한 줄 ${state.passed} / ${state.need}`)),
    dataManager(), dashboard(), h("h2", {}, "내 활동"),
    h("a", { href: "#/contributor/" + state.user.id }, "내 공개 기여자 프로필"),
    h("p", {}, `고친 줄 ${lines.length}개 · 검토 대기 ${count("waiting")} · 검토 완료 ${count("done")} · 남이 다시 고침 ${count("changed")}`),
    h("p", { class: "links" }, h("a", { href: "#/mine" }, "내 기여"), h("a", { href: "#/marks" }, "책갈피"),
      h("a", { href: "#/inbox" }, "알림"), h("a", { href: "./privacy.html" }, "개인정보 안내")),
    !state.admin && assignments(), sessions(), leave()];
}
