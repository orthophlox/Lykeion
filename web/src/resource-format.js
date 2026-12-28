// 참고문헌의 입력값을 바꾸거나 추측하지 않고 검색·복사에 사용한다.
const clean = (value) => String(value ?? "").trim();
const fold = (value) => clean(value).normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();

export function resourceUrl(value) {
  if (typeof value !== "string" || !/^https:\/\/[^\s]+$/i.test(value)) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname && !url.username && !url.password ? url : null;
  } catch {
    return null;
  }
}

export function resourceMatches(resource, query) {
  const fields = [resource.title, resource.author, resource.publisher, resource.year,
    resource.isbn, clean(resource.isbn).replace(/[-\s]/g, ""), resource.grp, resource.note, resource.url];
  const haystack = fold(fields.map(clean).join(" "));
  return fold(query).split(/\s+/).filter(Boolean).every((term) => haystack.includes(term));
}

// 자유 형식 문헌은 원래 서지 문구를 보존한다. 누락된 출판 정보는 만들지 않는다.
export function resourceCitation(resource) {
  const author = clean(resource.author);
  const title = clean(resource.title);
  const ref = resource.kind === "translation"
    ? [author && `${author} 옮김`, title && `『${title}』`, clean(resource.publisher), clean(resource.year)]
    : [title, author, clean(resource.publisher), clean(resource.year)];
  if (clean(resource.isbn)) ref.push(`ISBN ${clean(resource.isbn)}`);
  return [ref.filter(Boolean).join(" · "), resourceUrl(resource.url)?.href].filter(Boolean).join("\n");
}
