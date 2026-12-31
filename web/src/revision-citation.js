import { rowLink } from "./dom.js";
import { who } from "./state.js";

export function validRevisionId(value) {
  if (typeof value === "number" && !Number.isSafeInteger(value)) return false;
  const id = String(value);
  return /^[1-9]\d{0,18}$/.test(id) && BigInt(id) <= 9223372036854775807n;
}

export function revisionLink(slug, ref, revision) {
  if (!revision || revision.hidden_at || !validRevisionId(revision.id)) return null;
  return `#/revision/${encodeURIComponent(slug)}/${encodeURIComponent(ref)}/${revision.id}`;
}

export function citation(work, passage, base = location.href) {
  const { ref, text, rev } = passage;
  const place = ref.split("#")[0];
  const url = new URL(revisionLink(work.slug, ref, rev) ?? rowLink(work.slug, ref), base).href;
  return [`${work.author_ko}, 『${work.title_ko}』 ${place}`, (!rev?.hidden_at && rev?.source_at_save?.text) || text,
    rev && !rev.hidden_at && `${rev.body} (번역: ${who(rev)}, Ex ArchivO, CC BY-SA 4.0)`,
    url].filter(Boolean).join("\n");
}
