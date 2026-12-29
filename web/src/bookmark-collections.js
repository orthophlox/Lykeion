// 책갈피 모음은 다른 사람에게 공개하지 않는다.
import { db, listMarks } from "./data.js";
import { rowLink } from "./dom.js";
import { state } from "./state.js";

const KEY = "lyceum.bookmark-collections";

function localCollections() {
  try {
    const items = JSON.parse(localStorage.getItem(KEY));
    return Array.isArray(items) ? items.filter(item => typeof item?.id === "string" && typeof item.name === "string") : [];
  } catch {
    return [];
  }
}

function dataFrom({ data, error }) {
  if (error) throw new Error(error.message);
  return data;
}

export async function listCollections(user) {
  if (!db) return localCollections();
  const rows = dataFrom(await db.from("bookmark_collections").select("id,name").eq("user_id", user).order("name"));
  return rows.map(({ id, name }) => ({ id: String(id), name }));
}

function replaceLocalMarks(marks) {
  localStorage.setItem("lyceum.marks", JSON.stringify(marks));
}

export async function saveCollection(user, id, name) {
  if (db) {
    const saved = dataFrom(await db.rpc("save_bookmark_collection", { p_user: user, p_id: id, p_name: name }));
    return String(saved);
  }
  const groups = localCollections();
  if (groups.some(group => group.id !== id && group.name === name)) throw new Error("duplicate");
  const key = id ?? crypto.randomUUID();
  if (name === null) {
    const marks = await listMarks();
    replaceLocalMarks(marks.map(mark => mark.collection === key ? { ...mark, collection: "" } : mark));
  }
  const rest = groups.filter(group => group.id !== key);
  localStorage.setItem(KEY, JSON.stringify(name === null ? rest : [...rest, { id: key, name }]));
  return key;
}

export async function moveBookmark(user, mark, collection) {
  if (db) {
    dataFrom(await db.rpc("move_bookmark", { p_user: user, p_passage: mark.id, p_collection: collection || null }));
    return;
  }
  const marks = await listMarks();
  replaceLocalMarks(marks.map(m => m.slug === mark.slug && m.ref === mark.ref ? { ...m, collection } : m));
}

export function exportCollection(group, marks, workName) {
  const cell = (value) => {
    const text = String(value ?? "");
    const safe = /^[\t\r\n]|^\s*[=+\-@]/.test(text) ? `'${text}` : text;
    return `"${safe.replace(/"/g, '""')}"`;
  };
  const rows = [["모음", "작품", "번호", "링크", "메모"], ...marks.map(mark => [
    group.name, workName(mark.slug), mark.ref, new URL(rowLink(mark.slug, mark.ref), location.href).href, mark.memo,
  ])];
  const file = new Blob(["\uFEFF", rows.map(row => row.map(cell).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = "lykeion-bookmarks.csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
