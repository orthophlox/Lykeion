// 검토 현황: 작품별 진행률과 검토를 기다리는 줄.
import { db, decideReviewQueue, listWorks, progress, REVIEW_QUEUE_LIMIT, reviewCandidate, reviewQueue } from "./data.js";
import { h, refLabel, rowLink } from "./dom.js";
import { diffWords } from "./diff.js";
import { explain } from "./messages.js";
import { validRevisionId } from "./revision-citation.js";
import { can, canReview, state, statusOf, when, who } from "./state.js";

const percent = (n, total) => (total ? Math.floor((n / total) * 100) : 0);
const reviewLink = (row) => `#/review/${encodeURIComponent(row.work_slug)}/${encodeURIComponent(row.ref)}/${row.rev.id}`;
const queueLink = (slug) => `#/review/${encodeURIComponent(slug)}`;

async function reviewEditor(slug, ref, id) {
  const back = h("a", { href: queueLink(slug) }, "이 작품의 검토 대기열");
  const row = db && validRevisionId(id) && await reviewCandidate(slug, ref);
  const rev = row?.rev;
  const heading = h("h1", {}, "번역 검토");
  const original = h("a", { href: rowLink(slug, ref) }, "본문 열기");
  if (!rev || String(rev.id) !== id || rev.is_ai || rev.hidden_at || rev.reviewed_at || rev.changes_requested_at) {
    return [heading, h("p", {}, "이 판은 더 이상 검토 대기 중이 아닙니다."), h("p", {}, back, " · ", original)];
  }
  const previous = rev.previous?.hidden_at ? null : rev.previous;
  const compare = h("div", { class: "review-comparison proposal-grid" },
    h("section", { class: "proposal-card current" }, h("h2", {}, "이전 번역"), h("p", { class: "body proposal-diff" }, previous?.body ?? "비교할 이전 번역이 없습니다."),
      previous?.notes && h("p", { class: "notes" }, previous.notes)),
    h("section", { class: "proposal-card" }, h("h2", {}, "현재 번역"), h("p", { class: "body proposal-diff" }, previous
      ? diffWords(previous.body, rev.body).map(({ type, text }) => h(type === "add" ? "ins" : type === "del" ? "del" : "span", {}, text))
      : rev.body), rev.notes && h("p", { class: "notes" }, rev.notes),
    h("p", { class: "meta" }, who(rev), " · ", when(rev.created_at))));
  const contents = [heading, h("p", { class: "lead" }, row.ref.replace("#", "·"), " · ", back, " · ", original),
    h("p", { class: "original" }, row.text), compare];
  if (!state.user || !canReview()) return [...contents, h("p", {}, "검토 권한이 있는 계정으로 로그인하면 처리할 수 있습니다.")];
  if (!state.admin && state.user.id === rev.author?.id) return [...contents, h("p", {}, "자신이 쓴 판은 검토할 수 없습니다.")];
  const owner = state.user.id;
  const status = h("p", { role: "status", class: "notes" });
  const approve = h("button", { type: "button" }, "승인하고 다음");
  const feedback = h("textarea", { rows: 3, maxlength: 1980, "aria-label": "수정 요청 사유" });
  const request = h("button", { type: "submit" }, "수정 요청하고 다음");
  const correction = can("comment") && h("form", {}, h("label", {}, "수정 요청 사유", feedback),
    h("p", { class: "notes" }, "사유는 이 줄의 공개 토론에 남습니다."), request);
  const nextButton = h("button", { type: "button", hidden: true }, "다음 대기판 찾기");
  let busy = false;
  let submitted = false;

  function disable(on) {
    approve.disabled = request.disabled = feedback.disabled = on;
  }

  async function next(message) {
    if (!status.isConnected || state.user?.id !== owner) return;
    nextButton.disabled = true;
    try {
      const rows = await reviewQueue(slug, { excludeAuthor: state.admin ? null : owner });
      if (!status.isConnected || state.user?.id !== owner) return;
      const nextRow = rows.find((item) => String(item.rev.id) !== id);
      if (nextRow) location.hash = reviewLink(nextRow);
      else {
        nextButton.hidden = true;
        status.textContent = `${message} 이 작품에 더 검토할 판이 없습니다.`;
      }
    } catch (error) {
      status.textContent = `${message} ${explain(error, "다음 대기판을 불러오지 못했습니다")}`;
      nextButton.hidden = false;
    } finally {
      nextButton.disabled = false;
    }
  }

  async function decide(reason) {
    if (busy || submitted || state.user?.id !== owner || !canReview()) return;
    if (reason === "") {
      status.textContent = "수정 요청 사유를 입력해 주세요.";
      feedback.focus();
      return;
    }
    busy = true;
    disable(true);
    status.textContent = "검토 내용을 저장하는 중입니다.";
    try {
      await decideReviewQueue(id, reason);
      submitted = true;
      if (!status.isConnected || state.user?.id !== owner) return;
      feedback.defaultValue = feedback.value;
      nextButton.dataset.message = reason === null ? "검토를 승인했습니다." : "수정 요청을 남겼습니다.";
      status.textContent = nextButton.dataset.message;
      await next(nextButton.dataset.message);
    } catch (error) {
      if (!status.isConnected || state.user?.id !== owner) return;
      status.textContent = explain(error, "검토 내용을 저장하지 못했습니다");
      if (error.message === "review_queue_changed") {
        submitted = true;
        nextButton.dataset.message = status.textContent;
        nextButton.hidden = false;
      }
    } finally {
      busy = false;
      if (!submitted) disable(false);
    }
  }
  approve.addEventListener("click", () => decide(null));
  if (correction) correction.addEventListener("submit", (event) => {
    event.preventDefault();
    decide(feedback.value.trim());
  });
  nextButton.addEventListener("click", () => next(nextButton.dataset.message));
  return [...contents, h("div", { class: "toolbar" }, approve, nextButton), correction, status];
}

export async function reviewView(slug = "", ref = "", id = "") {
  if (slug && ref && id) return reviewEditor(slug, ref, id);
  const fetchQueue = (slug = "") => reviewQueue(slug).then((rows) => ({ rows })).catch(() => ({ failed: true }));
  const [works, stats, queue] = await Promise.all([listWorks(), progress(), db ? fetchQueue(slug) : { rows: [] }]);
  const by = new Map(stats.map((s) => [s.slug, s]));
  const title = new Map(works.map((w) => [w.slug, w.title_ko]));
  const bar = (label, n, total) => h("div", { class: "progress" },
    h("span", {}, `${label} ${n}/${total} (${percent(n, total)}%)`), h("progress", { max: total || 1, value: n }));
  const stat = (w) => by.get(w.slug) ?? { total: 0, translated: 0, edited: 0, reviewed: 0 };
  // 번역이 있는 작품을 사람이 고친 줄, 번역한 줄이 많은 순으로 먼저 보이고 나머지는 접어 둔다.
  const started = works.filter((w) => stat(w).translated > 0)
    .sort((a, b) => stat(b).edited - stat(a).edited || stat(b).translated - stat(a).translated);
  const empty = works.filter((w) => !(stat(w).translated > 0));
  const item = (w) => {
    const s = stat(w);
    return h("li", {}, h("a", { href: `#/w/${encodeURIComponent(w.slug)}` }, w.title_ko),
      bar("번역", s.translated, s.total), bar("사람이 수정", s.edited, s.total), bar("검토 완료", s.reviewed, s.total));
  };
  // 전체 작품과 특정 작품 모두 DB에서 읽으므로 첫 100건 밖의 작품도 조회할 수 있다.
  const work = h("select", { "aria-label": "검토 대기 작품" },
    h("option", { value: "" }, "모든 작품"),
    works.map((w) => h("option", { value: w.slug }, `${w.title_ko} · ${w.author_ko ?? w.author ?? ""}`)));
  work.value = slug;
  const mode = h("select", { "aria-label": "검토 대기열 정렬" },
    h("option", { value: "oldest" }, "오래 기다린 순"),
    h("option", { value: "grouped" }, "작품별 묶기"));
  const refresh = h("button", { type: "button" }, "새로고침");
  const status = h("p", { role: "status", class: "notes" });
  const queuePanel = h("div", { class: "review-queue" });
  let current = queue;
  let ticket = 0;
  let loading = false;

  const list = (rows, grouped = false) => h("ul", { class: "recent" }, rows.map((r) => h("li", {},
    h("a", { href: rowLink(r.work_slug, r.ref) }, grouped ? refLabel(r.ref) : `${title.get(r.work_slug) ?? r.work_slug} ${refLabel(r.ref)}`),
    state.user && canReview() && (state.admin || state.user.id !== r.rev.author?.id)
      && h("p", {}, h("a", { href: reviewLink(r) }, "번역 검토 열기")),
    h("p", { class: "body" }, r.rev.body),
    h("div", { class: "meta" }, h("span", { class: statusOf(r.rev)[1] }, statusOf(r.rev)[0]),
      h("span", {}, who(r.rev)), h("time", {}, when(r.rev.created_at))))));

  function paint() {
    if (loading) return;
    if (!db) {
      queuePanel.replaceChildren(h("p", {}, "검토 대기열은 데이터베이스 연결 후 확인할 수 있습니다."));
      return;
    }
    if (current.failed) {
      status.textContent = "검토 대기열을 불러오지 못했습니다. 새로고침해 주세요.";
      queuePanel.replaceChildren();
      return;
    }
    const rows = current.rows.slice(0, REVIEW_QUEUE_LIMIT);
    status.textContent = rows.length === 0 ? "현재 검토 대기 중인 수정이 없습니다."
      : current.rows.length > REVIEW_QUEUE_LIMIT ? "가장 오래된 100건 표시 · 추가 대기 있음" : `검토 대기 ${rows.length}건 표시`;
    if (rows.length === 0) {
      queuePanel.replaceChildren();
      return;
    }
    if (mode.value === "oldest") {
      queuePanel.replaceChildren(list(rows));
      return;
    }
    const grouped = new Map();
    for (const row of rows) {
      if (!grouped.has(row.work_slug)) grouped.set(row.work_slug, []);
      grouped.get(row.work_slug).push(row);
    }
    queuePanel.replaceChildren(...[...grouped.entries()].map(([slug, items]) =>
      h("section", { class: "review-queue-work" }, h("h3", {}, `${title.get(slug) ?? slug} · ${items.length}건`), list(items, true))));
  }

  async function reload() {
    const mine = ++ticket;
    loading = true;
    refresh.disabled = true;
    status.textContent = "검토 대기열을 불러오는 중입니다.";
    queuePanel.replaceChildren();
    const next = await fetchQueue(work.value);
    if (mine !== ticket) return;
    current = next;
    loading = false;
    refresh.disabled = false;
    paint();
  }

  work.addEventListener("change", reload);
  mode.addEventListener("change", paint);
  refresh.addEventListener("click", reload);
  paint();

  return [h("h1", {}, "검토 현황"),
    h("p", { class: "lead" }, "작품별 진행률과 사람이 수정한 번역의 검토 상태를 구분해 확인합니다."),
    h("section", { class: "dash-section" },
      h("div", { class: "dash-section-head" }, h("h2", {}, "검토 대기열"),
        h("p", {}, "오래 기다린 수정을 최대 100건 표시합니다. 작품별로도 조회할 수 있습니다.")),
      db && h("div", { class: "jump search" }, work, mode, refresh), status, queuePanel),
    h("h2", {}, "작품별 진행률"),
    started.length === 0 ? h("p", {}, "번역이 있는 작품이 아직 없습니다.") : h("ul", { class: "recent" }, started.map(item)),
    empty.length > 0 && h("details", {}, h("summary", {}, `아직 번역이 없는 작품 ${empty.length}편`),
      h("ul", {}, empty.map((w) => h("li", {}, h("a", { href: `#/w/${encodeURIComponent(w.slug)}` }, w.title_ko)))))];
}
