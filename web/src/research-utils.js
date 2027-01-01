import { structuredPassages } from "./structured-export.js";

const words = text => text.normalize("NFC").toLowerCase().match(/\p{L}[\p{L}\p{M}]*/gu) ?? [];

export function frequencies(rows) {
  const counts = new Map();
  for (const row of rows) for (const word of words(row.text)) counts.set(word, (counts.get(word) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1]);
}

export function morphology(forms, condition) {
  const terms = condition.toLowerCase().split(/\s+/);
  return Object.entries(forms).flatMap(([word, options]) => options.flatMap(a => {
    const info = [a.lemma, a.ko, a.parse].filter(Boolean).join(" · ");
    return terms.every(term => info.toLowerCase().includes(term)) ? [[word, info]] : [];
  }));
}

export function quality(rows, terms) {
  const rules = new Map(terms.map(t => [t.term.normalize("NFC").toLowerCase(), t.korean]));
  return rows.flatMap((row, index) => {
    const body = row.rev?.body?.trim();
    const prev = rows[index - 1];
    const warnings = [];
    if (!body) warnings.push("미번역");
    else {
      if (prev && prev.text !== row.text && body === prev.rev?.body?.trim()) warnings.push("앞줄과 동일");
      if (row.text.length > 80 && body.length < row.text.length / 8) warnings.push("짧은 번역");
      const numbers = new Set(body.match(/\d+/g));
      if (row.text.match(/\d+/g)?.some(n => !numbers.has(n))) warnings.push("숫자 확인");
      for (const word of new Set(words(row.text))) {
        const expected = rules.get(word);
        if (expected && !body.includes(expected)) warnings.push(word + " → " + expected);
      }
    }
    return warnings.length ? [{ row, warnings }] : [];
  });
}

export const statusLabels = {
  untranslated: "미번역", ai_draft: "AI 초안", unreviewed: "미검토", reviewed: "검토 완료",
};

export function comparePassages(slug, rows, file) {
  if (!["exarchivo-passage-export", "lykeion-passage-export"].includes(file?.format) ||
      file.work?.slug !== slug || !Array.isArray(file.passages) || !file.passages.length ||
      (file.version != null && file.version !== 1)) throw new Error("invalid_export");
  const byRef = new Map();
  for (const p of file.passages) {
    if (![p?.ref, p?.original, p?.translation].every(s => typeof s === "string") || !p.ref.trim() ||
        (p.translation_status != null && (typeof p.translation_status !== "string" || !Object.hasOwn(statusLabels, p.translation_status)))) throw new Error("invalid_export");
    if (byRef.has(p.ref)) throw new Error("duplicate_ref");
    byRef.set(p.ref, p);
  }
  const changes = [], currentOnly = [];
  const seen = new Set();
  for (const current of structuredPassages(rows)) {
    if (seen.has(current.ref)) throw new Error("duplicate_ref");
    seen.add(current.ref);
    const previous = byRef.get(current.ref);
    if (!previous) {
      currentOnly.push(current);
      continue;
    }
    byRef.delete(current.ref);
    const fields = ["original", "translation", "translation_status"].filter(key =>
      previous[key] != null && previous[key] !== current[key]);
    if (fields.length) changes.push({ current, previous, fields });
  }
  return { matched: rows.length - currentOnly.length, changes, currentOnly, fileOnly: [...byRef.values()] };
}

// 원어가 등장한 줄 안에서만 후보 표현을 센다. 긴 후보가 짧은 후보를 포함하면 긴 쪽을 우선한다.
export function consistency(rows, source, candidates) {
  const normalize = s => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/ς/g, "σ");
  const key = normalize(source.trim());
  const variants = [...new Set(candidates.split(",").map(s => s.trim().normalize("NFC")).filter(Boolean))]
    .sort((a, b) => b.length - a.length);
  if (!key || !variants.length) return [];
  const groups = new Map();
  for (const row of rows) {
    if (!words(row.text).some(w => normalize(w) === key)) continue;
    const text = row.rev?.body?.normalize("NFC") ?? "";
    const hits = [];
    let rest = text;
    for (const v of variants) {
      if (!rest.includes(v)) continue;
      hits.push(v);
      rest = rest.replaceAll(v, "\u0000");
    }
    const label = !text.trim() ? "미번역" : hits.length ? hits.join(" · ") : "후보 없음";
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label).push(row);
  }
  return [...groups];
}
