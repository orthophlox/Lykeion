// 줄별 주석·번역안·토론. 모두 comments 테이블의 kind로 구분한다.
import { addComment, adoptProposal, db, hideComment, listComments, resolveTalk } from "./data.js";
import { diffWords } from "./diff.js";
import { createCommentLoader } from "./comment-loader.js";
import { h } from "./dom.js";
import { explain } from "./messages.js";
import { can, canEdit, canReview, state, when } from "./state.js";

export const KINDS = { talk: "토론", grammar: "문법 주석", history: "역사 주석", philosophy: "철학 주석", proposal: "번역안" };
const ORDER = ["grammar", "history", "philosophy", "proposal", "talk"];

export function talkButton(passage, article) {
  if (!db) return null;
  let count = passage.talk?.[0]?.count ?? 0;
  const label = () => (count > 0 ? `주석·토론 ${count}` : "주석·토론");
  const button = h("button", { type: "button", class: count > 0 ? "talk has" : "talk", "aria-expanded": "false" }, label());
  let box = null;
  const loader = createCommentLoader(() => listComments(passage.id), paint, showError);

  const act = async (action, after = show) => {
    try {
      await action();
      await after();
    } catch (error) {
      alert(explain(error));
    }
  };

  function item(c) {
    const mine = state.user && (state.admin || c.author_id === state.user.id);
    return h("li", {},
      h("div", { class: "meta" }, h("span", { class: "kind" }, KINDS[c.kind]),
        h("strong", {}, c.author?.display_name ?? c.author_name ?? "이름 없음"), h("time", {}, when(c.created_at)),
        c.kind === "proposal" && state.user && canReview() && canEdit()
          && h("button", { type: "button", onclick: () => { if (confirm("이 번역안을 현재 번역으로 채택할까요?")) act(() => adoptProposal(c.id, passage.current_revision_id), state.render); } }, "채택"),
        c.resolved_at && h("span", { class: "badge done" }, "해결됨"),
        mine && c.kind === "talk" && h("button", { type: "button", onclick: () => act(() => resolveTalk(c.id, !c.resolved_at)) },
          c.resolved_at ? "토론 다시 열기" : "해결 처리"),
        mine && h("button", { type: "button", onclick: () => { if (confirm("이 글을 지울까요?")) act(() => hideComment(c.id)); } }, "삭제")),
      h("p", { class: "body" }, c.body),
      c.source && h("p", { class: "notes" }, `출처: ${c.source}`));
  }

  function proposalCard(c) {
    const body = passage.rev?.body ?? "";
    const diff = body
      ? diffWords(body, c.body).map((part) =>
        h(part.type === "add" ? "ins" : part.type === "del" ? "del" : "span", {}, part.text))
      : [c.body];
    const mine = state.user && (state.admin || c.author_id === state.user.id);
    return h("div", { class: "proposal-card" },
      h("div", { class: "proposal-card-head" },
        h("strong", {}, c.author?.display_name ?? c.author_name ?? "이름 없음"),
        h("time", {}, when(c.created_at))),
      h("p", { class: "body proposal-diff" }, diff),
      h("div", { class: "meta" },
        state.user && canReview() && canEdit()
          && h("button", { type: "button", onclick: () => {
            if (confirm("이 번역안을 현재 번역으로 채택할까요?")) {
              act(() => adoptProposal(c.id, passage.current_revision_id), state.render);
            }
          } }, "채택"),
        mine && h("button", { type: "button", onclick: () => {
          if (confirm("이 번역안을 지울까요?")) act(() => hideComment(c.id));
        } }, "삭제")));
  }

  function form() {
    const kind = h("select", { "aria-label": "종류" }, Object.entries(KINDS).map(([value, name]) => h("option", { value }, name)));
    kind.value = "talk";
    const input = h("textarea", { rows: 2, maxlength: 2000, required: true, "aria-label": "내용" });
    const source = h("input", { maxlength: 300, placeholder: "출처 (예: Smyth §1551, Burnet 1924)", "aria-label": "출처", hidden: true });
    kind.addEventListener("change", () => { source.hidden = !["grammar", "history", "philosophy"].includes(kind.value); });
    return h("form", { onsubmit: (event) => { event.preventDefault(); act(() => addComment(passage.id, input.value, kind.value, source.hidden ? "" : source.value)); } },
      kind, input, source, h("button", { type: "submit" }, "남기기"));
  }

  function paint(comments) {
    comments.sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || a.id - b.id);
    count = comments.length;
    button.textContent = label();
    button.classList.toggle("has", count > 0);
    const proposals = comments.filter((c) => c.kind === "proposal");
    const discussion = comments.filter(c => c.kind !== "proposal" && !c.resolved_at);
    const resolved = comments.filter(c => c.resolved_at);
    const comparison = proposals.length ? h("section", { class: "proposal-comparison", "aria-label": "번역안 비교" },
      h("h3", {}, `번역안 비교 (${proposals.length})`),
      proposals.length > 1 && proposalPair(proposals),
      h("p", { class: "notes" }, "현재 번역을 기준으로 각 번역안의 차이를 표시합니다. 추가된 부분은 밑줄, 삭제된 부분은 취소선으로 나타냅니다."),
      h("div", { class: "proposal-grid" },
        h("div", { class: "proposal-card current" },
          h("div", { class: "proposal-card-head" }, h("strong", {}, "현재 번역")),
          h("p", { class: "body" }, passage.rev?.body ?? "아직 채택된 번역이 없습니다.")),
        ...proposals.map(proposalCard))) : null;
    box.replaceChildren(...[
      comparison,
      discussion.length ? h("ul", { class: "recent" }, discussion.map(item)) : "",
      resolved.length ? h("details", {}, h("summary", {}, "해결된 토론 " + resolved.length + "건"),
        h("ul", { class: "recent" }, resolved.map(item))) : null,
      comments.length === 0 ? h("p", { class: "empty" }, "아직 주석이나 댓글이 없습니다.") : "",
      state.user && can("comment") ? form() : h("p", { class: "notes" }, "댓글 권한이 있는 사용자만 쓸 수 있습니다.")].filter(Boolean));
    box.setAttribute("aria-busy", "false");
  }

  function showError(error) {
    box.setAttribute("aria-busy", "false");
    box.replaceChildren(
      h("p", { class: "error", role: "alert" }, explain(error, "주석·토론을 불러오지 못했습니다")),
      h("button", { type: "button", onclick: show }, "다시 불러오기"));
  }

  function show() {
    if (!box) return; // 글을 저장하는 동안 패널을 닫았을 수 있다.
    box.setAttribute("aria-busy", "true");
    box.replaceChildren(h("p", { class: "notes", role: "status" }, "주석·토론을 불러오는 중입니다."));
    return loader.load();
  }

  button.addEventListener("click", () => {
    if (box) {
      loader.cancel();
      box.remove();
      box = null;
    } else {
      box = h("section", { class: "comments" });
      article.append(box);
      show();
    }
    button.setAttribute("aria-expanded", String(box !== null));
  });
  return button;
}

function proposalPair(proposals) {
  const picker = label => h("select", { "aria-label": label }, proposals.map((p, i) =>
    h("option", { value: i }, (i + 1) + " · " + (p.author?.display_name ?? p.author_name ?? "기여자"))));
  const left = picker("기준 번역안"), right = picker("대조 번역안");
  right.selectedIndex = 1;
  const result = h("div", { class: "proposal-pair" });
  function draw() {
    if (left.value === right.value) {
      result.textContent = "서로 다른 번역안을 선택하세요.";
      return;
    }
    const parts = diffWords(proposals[left.value].body, proposals[right.value].body);
    const column = (kind, tag) => h("p", { class: "body proposal-diff" },
      parts.map(p => p.type === "same" ? p.text : p.type === kind && h(tag, {}, p.text)));
    result.replaceChildren(column("del", "del"), column("add", "ins"));
  }
  left.onchange = right.onchange = draw;
  return h("details", { ontoggle: e => { if (e.currentTarget.open) draw(); } },
    h("summary", {}, "번역안끼리 대조"), left, right, result);
}
