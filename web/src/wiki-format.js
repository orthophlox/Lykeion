import { h, rowLink } from "./dom.js";
import { fold } from "./original-index.js";

export const currentSlug = page => page.aliases?.at(-1) || page.slug;
export const address = page => "#/concepts/" + currentSlug(page);
export const terms = page => page.terms.split(/[·,]/).map(t => t.trim()).filter(Boolean);
export const findPage = (pages, target) => pages.find(p => p.slug === target || p.aliases?.includes(target)) ??
  pages.find(p => [p.name, ...terms(p)].some(t => fold(t) === fold(target)));
const linkPattern = /\[\[([^\[\]|\n]{1,180})(?:\|([^\[\]\n]{1,180}))?\]\]/gu;

export function links(body) {
  return [...body.matchAll(linkPattern)].map(([, target, label]) => {
    const source = /^원전:([a-z0-9-]+):([^\s:]+)$/u.exec(target);
    return source ? { slug: source[1], ref: source[2], label: label || source[1] + " " + source[2] }
      : { target, label: label || target };
  });
}

export function renderBody(body, pages) {
  const notes = new Map();
  const lines = body.split("\n");
  for (const line of lines) {
    const note = /^\[\^([\w-]+)\]:\s*(.+)/.exec(line);
    if (note) notes.set(note[1], note[2]);
  }
  const inline = line => line.split(/(\[\[[^\[\]\n]+\]\]|\[\^[\w-]+\]|\*\*[^*]+\*\*|\*[^*]+\*)/gu).map(part => {
    if (part.startsWith("[[")) {
      const info = links(part)[0];
      if (!info) return part;
      if (info.slug) return h("a", { href: rowLink(info.slug, info.ref) }, info.label);
      const page = findPage(pages, info.target);
      return page ? h("a", { href: address(page) }, info.label) : h("span", { class: "error" }, part);
    }
    if (part.startsWith("[^")) {
      const id = part.slice(2, -1);
      return h("sup", { title: notes.get(id) ?? "출처 필요" }, "[" + id + "]");
    }
    if (part.startsWith("**") && part.endsWith("**")) return h("strong", {}, part.slice(2, -2));
    if (part.startsWith("*") && part.endsWith("*") && part.length > 2) return h("em", {}, part.slice(1, -1));
    return part;
  });
  const root = h("div", { class: "wiki-body" });
  let list;
  for (const line of lines) {
    if (!line.trim() || /^\[\^[\w-]+\]:\s*.+/.test(line)) continue;
    if (line.startsWith("- ")) {
      if (!list) { list = h("ul"); root.append(list); }
      list.append(h("li", {}, inline(line.slice(2))));
      continue;
    }
    list = null;
    const heading = /^(#{1,3}) (.+)/.exec(line);
    root.append(heading ? h("h" + (heading[1].length + 1), {}, inline(heading[2])) : h("p", {}, inline(line)));
  }
  if (notes.size) root.append(h("h3", {}, "각주"), h("ol", {}, [...notes].map(([id, note]) => h("li", {}, "[" + id + "] ", inline(note)))));
  return root;
}

export function referenceIndex(pages) {
  const index = new Map();
  for (const page of pages) {
    const refs = links(page.body).filter(l => l.slug);
    for (const key of new Set(refs.map(r => r.slug + ":" + r.ref))) {
      if (!index.has(key)) index.set(key, []);
      index.get(key).push({ page, refs });
    }
  }
  return index;
}

export function crossReferences(index, slug, row) {
  const items = index.get(slug + ":" + row.ref);
  if (!items) return null;
  return h("details", { class: "no-print" }, h("summary", {}, "관련 원전 · " + items.map(i => i.page.name).join(", ")),
    items.map(({ page, refs }) => h("div", {}, h("a", { href: address(page) }, page.name),
      h("ul", {}, refs.filter(r => r.slug !== slug || r.ref !== row.ref).map(r =>
        h("li", {}, h("a", { href: rowLink(r.slug, r.ref) }, r.label)))))));
}

// 같은 제목이 여러 번 나와도 문단의 문자 위치를 사용한다.
export function sections(body) {
  return [...body.matchAll(/[^\n]+/g)].filter(m => m[0].trim()).map(m => ({
    start: m.index, end: m.index + m[0].length, value: m[0],
  }));
}

export function replaceSection(body, section, value) {
  if (!section) return value;
  if (body.slice(section.start, section.end) !== section.value) throw new Error("conflict");
  return body.slice(0, section.start) + value + body.slice(section.end);
}

export function threads(notes) {
  const visible = notes.filter(n => !n.report && !n.closed);
  const roots = new Map(visible.filter(n => !n.parent_id).map(n => [n.id, { root: n, replies: [] }]));
  for (const note of visible) {
    if (!note.parent_id) continue;
    const thread = roots.get(note.parent_id);
    if (thread) thread.replies.push(note);
    else roots.set(note.id, { root: note, replies: [] });
  }
  return [...roots.values()].map(t => ({ ...t, replies: t.replies.reverse() }));
}

export function contributors(versions) {
  const people = new Map();
  for (const v of versions) {
    if (!v.author_id) continue;
    const person = people.get(v.author_id) ?? {
      name: v.writer?.display_name ?? "기여자", edits: 0, reviewed: 0, latest: 0,
    };
    person.edits++;
    if (v.reviewed_at) person.reviewed++;
    person.latest = Math.max(person.latest, v.version);
    people.set(v.author_id, person);
  }
  return [...people.values()].sort((a, b) => b.edits - a.edits || b.latest - a.latest);
}
