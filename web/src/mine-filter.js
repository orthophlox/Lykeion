const normalize = (value) => String(value ?? "").normalize("NFKC").toLowerCase();

export function filterMineLines(lines, titles, query = "", status = "") {
  const words = normalize(query).trim().split(/\s+/).filter(Boolean);
  return lines.filter((line) => {
    if (status && line.state !== status) return false;
    const haystack = [line.work_slug, titles.get(line.work_slug), line.ref, line.body].map(normalize).join(" ");
    return words.every((word) => haystack.includes(word));
  });
}
