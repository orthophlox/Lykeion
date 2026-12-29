const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
const original = (value) => value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
  .replace(/ς/g, "σ").replace(/[^\p{L}\p{N}\s]|ʼ/gu, "");
const translated = (value) => value.normalize("NFC").toLowerCase();

export const fold = (text) => original(text).replace(/\s+/g, " ").trim();

// 정규화한 검색 위치를 원래 글자로 되돌려 악센트와 숨표를 그대로 표시한다.
export function searchExcerpt(text, query, language) {
  const normalize = language === "original" ? original : translated;
  const needle = normalize(query).replace(/\s+/g, " ").trim();
  const segments = [...segmenter.segment(text)];
  let matched = "";
  const indices = [];
  for (let i = 0; i < segments.length; i += 1) {
    for (const character of normalize(segments[i].segment)) {
      const space = /\s/u.test(character);
      if (space && (!matched || matched.endsWith(" "))) continue;
      matched += space ? " " : character;
      for (let n = 0; n < character.length; n += 1) indices.push(i);
    }
  }
  const at = needle ? matched.indexOf(needle) : -1;
  if (at < 0) return { before: text, match: "", after: "" };

  const first = indices[at];
  const last = indices[at + needle.length - 1] + 1;
  const start = Math.max(0, first - 85);
  const end = Math.min(segments.length, last + 85);
  const portion = (a, b) => text.slice(segments[a]?.index ?? text.length, segments[b]?.index ?? text.length);
  return {
    before: (start > 0 ? "…" : "") + portion(start, first),
    match: portion(first, last),
    after: portion(last, end) + (end < segments.length ? "…" : ""),
  };
}
