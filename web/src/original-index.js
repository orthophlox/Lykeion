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

// 정규화로 사라진 부호와 결합 악센트까지 원래 문자열의 범위로 되돌린다.
export function matchRanges(text, query, original) {
  if (!query) return [];
  if (!original) {
    const literal = query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return [...text.matchAll(new RegExp(literal, "giu"))].map(m => [m.index, m.index + m[0].length]);
  }
  const needle = fold(query);
  if (!needle) return [];
  const starts = [], ends = [];
  let normalized = "";
  for (const { 0: token, index } of text.matchAll(/[^\p{M}]\p{M}*/gu)) {
    const part = /^\s/.test(token) ? " " : fold(token);
    if (!part || (part === " " && (!normalized || normalized.endsWith(" ")))) continue;
    normalized += part;
    for (let i = 0; i < part.length; i++) {
      starts.push(index);
      ends.push(index + token.length);
    }
  }
  const ranges = [];
  for (let i = normalized.indexOf(needle); i >= 0; i = normalized.indexOf(needle, i + needle.length)) {
    const start = starts[i], end = ends[i + needle.length - 1];
    if (start < ranges.at(-1)?.[1]) ranges.at(-1)[1] = end;
    else ranges.push([start, end]);
  }
  return ranges;
}
