// 빌드와 브라우저가 같은 정규화·부분 문자열 규칙을 공유한다.
export const fold = text => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
  .replace(/ς/g, "σ").replace(/[^\p{L}\p{N}\s]|ʼ/gu, "").replace(/\s+/g, " ").trim();

export function grams(text) {
  const letters = Array.from(text);
  const keys = new Set();
  for (let i = 2; i < letters.length; i++) keys.add(letters[i - 2] + letters[i - 1] + letters[i]);
  return keys;
}

export function candidates(works, needle, index, edited) {
  const known = new Set(index.slugs);
  const lists = [...grams(needle)].map(key => index.postings[key] ?? []);
  if (!lists.length) return works;
  lists.sort((a, b) => a.length - b.length);
  const allowed = new Set(lists[0]);
  for (const ids of lists.slice(1)) {
    const present = new Set(ids);
    for (const i of allowed) if (!present.has(i)) allowed.delete(i);
  }
  const matches = new Set([...allowed].map(i => index.slugs[i]));
  return works.filter(({ slug }) => edited.has(slug) || !known.has(slug) || matches.has(slug));
}

let pending;
export async function loadOriginalIndex() {
  pending ??= (async () => {
    const response = await fetch("./search/original-v1.gz", { cache: "no-cache" });
    if (!response.ok) throw new Error();
    const bytes = new Uint8Array(await response.arrayBuffer());
    const raw = new Blob([bytes]).stream();
    const index = await new Response(bytes[0] === 31 ? raw.pipeThrough(new DecompressionStream("gzip")) : raw).json();
    if (index.version !== 1 || !Array.isArray(index.slugs) || !index.postings) throw new Error();
    return index;
  })().catch(error => { pending = null; throw error; });
  return pending;
}
