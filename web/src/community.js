import { db, listWorks } from "./data.js";
import { h, toast } from "./dom.js";
import { state, can, when } from "./state.js";
import { threads } from "./wiki-format.js";
import { explain } from "./messages.js";

const button = (label, onclick) => h("button", { type: "button", onclick }, label);
const profileLink = (id, name) => h("a", { href: "#/contributor/" + encodeURIComponent(id) }, name);

async function query(request) {
  const { data, error } = await request;
  if (error) throw new Error(error.message);
  return data;
}

async function pages(build) {
  const rows = [];
  for (let i = 0; ; i += 200) {
    const batch = await query(build().range(i, i + 199).abortSignal(AbortSignal.timeout(15000)));
    rows.push(...batch);
    if (batch.length < 200) return rows;
  }
}

function section(title, load) {
  const content = h("div");
  const panel = h("details", { class: "community" }, h("summary", {}, title), content);
  let loaded = false;
  async function refresh() {
    loaded = true;
    content.textContent = "불러오는 중…";
    try { content.replaceChildren(await load(refresh)); }
    catch {
      content.replaceChildren("자료를 불러오지 못했습니다. ", button("다시 시도", refresh));
    }
  }
  panel.ontoggle = () => { if (panel.open && !loaded) refresh(); };
  return panel;
}

function board(slug) {
  return section("작품 토론", async refresh => {
    const posts = await pages(() => db.from("work_posts").select("*,writer:profiles(display_name)")
      .eq("slug", slug).order("id", { ascending: false }));
    const owner = state.user?.id;
    const writable = owner && can("comment");
    const content = h("div");
    const input = h("textarea", { rows: 3, maxlength: 2000, required: true, "aria-label": "작품 토론 내용" });
    const target = h("p", {}, "새 주제");
    const submit = h("button", {}, "공개 글 등록");
    let parent = null, dirty = false, pending = false;
    function track() {
      const next = Boolean(input.value);
      if (dirty !== next) state.dirty = Math.max(0, state.dirty + (next ? 1 : -1));
      dirty = next;
    }
    input.oninput = track;
    function reply(post) {
      if (pending) return;
      parent = post?.id ?? null;
      target.replaceChildren(post ? "답글 대상 · " + post.body.slice(0, 60) : "새 주제");
      if (post) target.append(button("새 주제로 전환", () => reply(null)));
      input.focus();
    }
    async function write(name, args) {
      if (pending || owner !== state.user?.id) return;
      pending = input.readOnly = submit.disabled = true;
      try {
        await query(db.rpc(name, args));
        if (!content.isConnected) return;
        input.value = "";
        track();
        await refresh();
      } catch (error) { toast(explain(error, "처리하지 못했습니다")); }
      finally { pending = input.readOnly = submit.disabled = false; }
    }
    if (writable) content.append(h("form", { onsubmit: e => {
      e.preventDefault();
      if (input.value.trim()) write("post_work", { p_slug: slug, p_parent: parent, p_body: input.value });
    } }, target, input, submit));
    function message(post) {
      return h("div", {}, h("strong", {}, post.writer?.display_name ?? "기여자"), " · ", when(post.created_at),
        h("p", { class: "body" }, post.body),
        writable && !post.parent_id && button("답글 쓰기", () => reply(post)),
        (state.admin || owner === post.author_id) && button("글 숨기기", () => {
          if (dirty) return toast("작성 중인 글을 먼저 마치세요.");
          if (confirm("이 글을 숨길까요? 답글은 공개 상태로 유지됩니다.")) write("hide_work_post", { p_id: post.id });
        }));
    }
    if (!posts.length) content.append(h("p", {}, "아직 공개 토론이 없습니다."));
    for (const { root, replies } of threads(posts)) {
      content.append(h("section", { class: "dash-section" }, message(root),
        replies.length > 0 && h("ol", {}, replies.map(r => h("li", {}, message(r))))));
    }
    return content;
  });
}

function goal(slug) {
  return section("검토 마일스톤", async refresh => {
    const [row] = await query(db.from("goal_progress").select("*").eq("slug", slug));
    const panel = h("div");
    if (!row) panel.append("설정된 목표가 없습니다.");
    else {
      const needed = Math.ceil(row.total * row.target / 100);
      const left = Math.max(0, needed - row.reviewed);
      const days = row.recent && Math.ceil(left * 30 / row.recent);
      panel.append(h("p", {}, row.due + "까지 검토 " + row.target + "% · " + row.reviewed + " / " + needed + "줄"),
        h("progress", { max: needed || 1, value: Math.min(needed, row.reviewed), "aria-label": "검토 목표 진행률" }),
        h("p", {}, !row.total ? "본문 없음" : !left ? "목표 달성" : days ? "남은 " + left + "줄 · 약 " + days + "일 예상" : "최근 검토 기록이 없어 예상 기간을 계산할 수 없습니다."),
        h("p", { class: "notes" }, "최근 30일 안에 검토된 현행 판 " + row.recent + "줄을 기준으로 추정합니다."));
    }
    if (state.admin) {
      const target = h("input", { type: "number", min: 1, max: 100, value: row?.target ?? 100, required: true });
      const due = h("input", { type: "date", value: row?.due, required: true });
      const save = async remove => {
        try {
          await query(db.rpc("set_work_goal", { p_slug: slug, p_target: remove ? null : Number(target.value), p_due: remove ? null : due.value }));
          await refresh();
        } catch (e) { toast(explain(e)); }
      };
      panel.append(h("form", { onsubmit: e => { e.preventDefault(); save(false); } },
        h("label", {}, "목표 검토율 (%)", target), h("label", {}, "기한", due), h("button", {}, "목표 저장"),
        row && button("목표 삭제", () => { if (confirm("이 목표를 삭제할까요?")) save(true); })));
    }
    return panel;
  });
}

const kinds = { translation: "번역", review: "검토", wiki: "사전 편집", wiki_review: "사전 승인" };
export function community(slug) {
  if (!db) return null;
  return [board(slug), goal(slug), section("공개 기여자 프로필", async () => {
    const rows = await pages(() => db.from("public_contributions").select("*").eq("slug", slug)
      .in("kind", ["translation", "review"]).order("member").order("kind"));
    const people = new Map(rows.map(r => [r.member, r.display_name]));
    return people.size ? h("ul", {}, [...people].map(([id, name]) => h("li", {}, profileLink(id, name)))) :
      h("p", {}, "공개 기여가 없습니다.");
  })];
}

export async function contributorView(id) {
  if (!db || !id) return [h("p", {}, "공개 프로필을 열 수 없습니다.")];
  const [rows, works] = await Promise.all([
    pages(() => db.from("public_contributions").select("*").eq("member", id)
      .order("last_at", { ascending: false }).order("kind").order("slug")),
    listWorks(),
  ]);
  if (!rows.length) return [h("p", {}, "표시할 공개 기여가 없습니다.")];
  const titles = new Map(works.map(w => [w.slug, w.title_ko]));
  return [h("h1", {}, rows[0].display_name + " · 공개 기여"),
    h("p", {}, "공개 판의 활동 횟수입니다. 숨김 처리된 판은 제외됩니다."),
    ...Object.entries(kinds).map(([kind, label]) => {
      const selected = rows.filter(r => r.kind === kind);
      const wiki = kind.startsWith("wiki");
      return h("details", { open: selected.length > 0 }, h("summary", {}, label + " · " +
        selected.reduce((n, r) => n + Number(r.actions), 0) + "회"),
        h("ul", {}, selected.map(r => h("li", {}, h("a", {
          href: (wiki ? "#/concepts/" : "#/work/") + encodeURIComponent(r.slug),
        }, wiki ? r.slug : titles.get(r.slug) ?? r.slug), " · " + r.actions + "회 · 최근 " + when(r.last_at)))));
    })];
}
