// 용례 색인이 제공한 범위 안에서 작품별 줄 수와 표시 이름을 계산한다.
export function indexedWorks(occurrences, catalog) {
  const names = new Map(catalog.map(work => [work.slug, work]));
  const counts = new Map();
  for (const [slug] of occurrences) counts.set(slug, (counts.get(slug) ?? 0) + 1);
  return [...counts].map(([slug, count]) => ({
    slug,
    count,
    title: names.get(slug)?.title_ko || names.get(slug)?.title || slug,
    author: names.get(slug)?.author_ko || "",
  }));
}

// 각 작품은 한 번씩 읽고, 일부 작품 오류가 다른 작품의 용례를 숨기지 않도록 한다.
export async function loadIndexedWorks(slugs, read) {
  const unique = [...new Set(slugs)];
  const results = new Map();
  for (let from = 0; from < unique.length; from += 6) {
    const batch = unique.slice(from, from + 6);
    const settled = await Promise.allSettled(batch.map(async slug => {
      const { work, rows } = await read(slug);
      return { work, rows: new Map(rows.map(row => [row.ref, row])) };
    }));
    for (let i = 0; i < batch.length; i++) {
      results.set(batch[i], settled[i].status === "fulfilled" ? settled[i].value : { failed: true });
    }
  }
  return results;
}

// 저자의 대략적인 활동기 기준. 개별 작품의 성립 연대를 뜻하지 않는다.
export const periods = {
  "고졸기": ["homerus"],
  "고전기": ["aeschylus","pindarus","sophocles","euripides","herodotus","thucydides","xenophon","plato","aristoteles"],
  "헬레니즘 초기": ["theophrastus"],
  "로마 제정기": ["plutarchus","epictetus","albinus","alexander","diogenes","porphyrius"],
  "고대 후기": ["dexippus","themistius","augustinus","proclus","syrianus","ammonius","asclepius","philoponus","olympiodorus","elias","simplicius","boethius","stephanus"],
  "비잔틴 중후기": ["eustratius","sophonias"],
};
export const authorKey = slug => slug.split("-")[0];
export const periodOf = slug => Object.keys(periods).find(k => periods[k].includes(authorKey(slug))) ?? "미분류";

export function usageCounts(entry, works, dimension) {
  const names = new Map(works.map(w => [w.slug, w]));
  const counts = new Map();
  const add = (slug, n) => {
    const work = names.get(slug);
    const key = dimension === "period" ? periodOf(slug) : dimension === "author" ?
      work?.author_ko || work?.author || "미분류" : slug;
    counts.set(key, (counts.get(key) ?? 0) + n);
  };
  if (entry.counts) Object.entries(entry.counts).forEach(([slug, n]) => add(slug, n));
  else entry.rows.forEach(([slug]) => add(slug, 1));
  return [...counts].sort((a, b) => b[1] - a[1]);
}
