import { db, loadPublicRevision } from "./data.js";
import { h, rowLink } from "./dom.js";
import { validRevisionId } from "./revision-citation.js";
import { statusOf, when, who } from "./state.js";

export async function revisionView(slug, ref, revisionId) {
  const back = h("a", { href: rowLink(slug, ref) }, "현재 본문 열기");
  if (!db) return [h("h1", {}, "인용된 번역판"), h("p", {}, "DB에 연결된 사이트에서 번역판을 열 수 있습니다."), back];
  const record = ref && validRevisionId(revisionId) ? await loadPublicRevision(slug, ref, revisionId) : null;
  if (!record || record.revision.hidden_at) {
    return [h("h1", {}, "번역판을 열 수 없습니다"), h("p", {}, "공개된 인용판이 없거나 주소가 바뀌었습니다."), back];
  }
  const { work, revision } = record;
  const { passage, source_at_save: source } = revision;
  const [status, badge] = statusOf(revision);
  const isCurrent = String(passage.current_revision_id) === String(revision.id);
  return [
    h("h1", {}, work.title_ko),
    h("p", { class: "lead" }, `${work.author_ko} · ${passage.ref.replace("#", "·")}`, " · ", back),
    h("section", {}, h("h2", {}, source ? "번역판 저장 당시 원문" : "현재 원문"),
      !source && h("p", { class:"notes" }, "저장 당시 원문 기록이 없어 현재 본문을 표시합니다."),
      h("p", { class: "original", lang: work.lang }, source?.text ?? passage.text),
      source && h("p", { class:"notes" }, [source.urn, source.edition?.base, source.edition?.editor, source.edition?.year].filter(Boolean).join(" · ")),
      source && passage.text && source.text !== passage.text && h("details", {}, h("summary", {}, "변경된 현재 원문"), h("p", { class:"original", lang:work.lang }, passage.text))),
    h("section", { class: "translation" },
      h("h2", {}, isCurrent ? "인용된 번역판 (현재)" : "인용된 이전 번역판"),
      h("div", { class: "meta" }, h("span", { class: badge }, status), who(revision),
        revision.created_at && h("time", { datetime: revision.created_at }, when(revision.created_at))),
      h("p", { class: "body" }, revision.body),
      revision.notes && h("p", { class: "notes" }, revision.notes)),
  ];
}
