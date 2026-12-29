// 표제어와 뜻, 출처 구절을 계정별 낱말장에 보관한다.
import { concordance, db, dictionaryShard, listWorks } from "./data.js";
import { h, refLabel, rowLink } from "./dom.js";
import { explain } from "./messages.js";
import { state } from "./state.js";

const KEY = "lyceum.vocabulary";
const canSaveWord = () => !db || Boolean(state.user?.id);

function localVocabulary() {
  try {
    const items = JSON.parse(localStorage.getItem(KEY));
    return Array.isArray(items) ? items.filter(item => typeof item?.lemma === "string" && ["grc", "lat"].includes(item.lang)) : [];
  } catch {
    return [];
  }
}

async function loadVocabulary(user) {
  if (!db) return localVocabulary();
  const { data, error } = await db.from("vocabulary_items").select("lang,lemma,meaning,passage:passages(work_slug,ref)")
    .eq("user_id", user).order("added_at", { ascending: false });
  if (error) throw new Error(error.message);
  return data.map(({ lang, lemma, meaning, passage }) => ({ lang, lemma, meaning, slug: passage?.work_slug, ref: passage?.ref }));
}

async function saveVocabulary(user, item, keep = true) {
  const { lang, lemma, meaning, slug, ref } = item;
  if (db) {
    const { error } = await db.rpc("save_vocabulary_item", {
      p_user: user, p_lang: lang, p_lemma: lemma, p_meaning: meaning ?? null,
      p_work: slug ?? null, p_ref: ref ?? null, p_on: keep,
    });
    if (error) throw new Error(error.message);
    return;
  }
  const all = localVocabulary();
  const same = saved => saved.lang === lang && saved.lemma === lemma;
  const existing = all.find(same);
  const next = { lang, lemma, meaning: meaning ?? existing?.meaning ?? "",
    slug: existing?.slug ?? slug, ref: existing?.ref ?? ref };
  localStorage.setItem(KEY, JSON.stringify(keep ? [next, ...all.filter(saved => !same(saved))] : all.filter(saved => !same(saved))));
}

async function firstMeaning(lang, entries) {
  const [, key, number] = entries[0] ?? [];
  if (!key) return "";
  const blocks = (await dictionaryShard(lang, number))?.[key] ?? [];
  return blocks.flatMap(block => block.parts).find(([kind, value]) => kind === "g" && value.trim())?.[1].trim() ?? "";
}

export function saveWordForm({ lang, lemma, meaning = "", slug, ref, entries = [] }) {
  if (!lemma || !canSaveWord()) return null;
  const user = state.user?.id ?? null;
  const input = h("input", { "aria-label": `${lemma} 낱말장 뜻`, maxlength: 1000, placeholder: "뜻 (비워 두면 사전 뜻풀이 사용)", value: meaning.slice(0, 1000) });
  const button = h("button", { type: "submit" }, "낱말장에 저장");
  const result = h("small", { role: "status" });
  return h("form", { class: "inline", onsubmit: async (event) => {
    event.preventDefault();
    if (button.disabled || (db && state.user?.id !== user)) return;
    button.disabled = input.disabled = true;
    result.textContent = "";
    try {
      const [definition, source] = await Promise.all([
        input.value.trim() || firstMeaning(lang, entries).catch(() => ""),
        slug ? [slug, ref] : concordance(lang).then(items => items?.[lemma]?.rows?.[0]).catch(() => null),
      ]);
      if (db && state.user?.id !== user) return;
      await saveVocabulary(user, { lang, lemma, meaning: definition.slice(0, 1000) || undefined, slug: source?.[0], ref: source?.[1] });
      result.replaceChildren("저장했습니다. ", h("a", { href: "#/vocabulary" }, "낱말장 열기"));
    } catch (error) {
      result.textContent = explain(error, "낱말을 저장하지 못했습니다");
    } finally {
      button.disabled = input.disabled = false;
    }
  } }, input, button, result);
}

export async function notebookView() {
  const heading = h("h1", {}, "낱말장");
  if (!canSaveWord()) return [heading, h("p", {}, "Google로 로그인하면 낱말장을 쓸 수 있습니다.")];
  const user = state.user?.id ?? null;
  const [{ items, error }, works] = await Promise.all([
    loadVocabulary(user).then(items => ({ items })).catch(error => ({ error })),
    listWorks().catch(() => []),
  ]);
  if (error) return [heading, h("p", { class: "error" }, explain(error, "낱말장을 불러오지 못했습니다")),
    h("button", { type: "button", onclick: state.render }, "다시 불러오기")];
  const names = new Map(works.map(work => [work.slug, work.title_ko]));
  const filter = h("input", { type: "search", "aria-label": "낱말장 검색", placeholder: "표제어·뜻 검색" });
  const none = h("p", { role: "status" });
  const entries = new Map();
  const compact = value => String(value ?? "").normalize("NFC").toLocaleLowerCase();
  function refresh() {
    const query = compact(filter.value.trim());
    let shown = false;
    for (const [item, element] of entries) {
      element.hidden = !compact(`${item.lemma} ${item.meaning}`).includes(query);
      shown ||= !element.hidden;
    }
    none.hidden = shown;
    none.textContent = entries.size ? "검색에 맞는 낱말이 없습니다." : "아직 저장한 낱말이 없습니다. 사전이나 본문 낱말 분석에서 저장하세요.";
  }
  const list = h("ul", { class: "recent" }, items.map(item => {
    const input = h("input", { "aria-label": `${item.lemma} 뜻 수정`, maxlength: 1000, value: item.meaning });
    const save = h("button", { type: "submit" }, "뜻 저장");
    const remove = h("button", { type: "button" }, "낱말 삭제");
    const result = h("small", { role: "status" });
    const row = h("li", {}, h("strong", { lang: item.lang }, item.lemma),
      item.slug && item.ref && h("a", { href: rowLink(item.slug, item.ref) }, ` · ${names.get(item.slug) ?? item.slug} ${refLabel(item.ref)}`),
      h("form", { class: "inline", onsubmit: async (event) => {
        event.preventDefault();
        await change(true);
      } }, input, save, remove, result));
    async function change(keep) {
      if (save.disabled || (db && state.user?.id !== user)) return;
      save.disabled = input.disabled = remove.disabled = true;
      try {
        const meaning = input.value.trim();
        await saveVocabulary(user, { lang: item.lang, lemma: item.lemma, meaning }, keep);
        if (keep) {
          item.meaning = meaning;
          result.textContent = "뜻을 저장했습니다.";
        } else {
          entries.delete(item);
          row.remove();
          filter.focus();
        }
        refresh();
      } catch (error) {
        result.textContent = explain(error);
      } finally {
        save.disabled = input.disabled = remove.disabled = false;
      }
    }
    remove.addEventListener("click", () => change(false));
    entries.set(item, row);
    return row;
  }));
  filter.addEventListener("input", refresh);
  refresh();
  return [heading, h("p", { class: "lead" }, db ? "저장한 낱말은 본인만 볼 수 있습니다." : "낱말은 이 브라우저에 저장됩니다."), filter, none, list];
}
