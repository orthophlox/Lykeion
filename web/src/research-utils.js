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

export function parallel(slug, rows, file) {
  if (!["exarchivo-passage-export", "lykeion-passage-export"].includes(file.format) || file.work?.slug !== slug || !Array.isArray(file.passages)) throw new Error();
  const byRef = new Map(file.passages.map(p => {
    if (![p.ref, p.original, p.translation].every(s => typeof s === "string")) throw new Error();
    return [p.ref, p];
  }));
  return rows.flatMap(row => {
    const previous = byRef.get(row.ref);
    return previous && (previous.original !== row.text || previous.translation !== (row.rev?.body ?? "")) ? [{ row, previous }] : [];
  });
}
