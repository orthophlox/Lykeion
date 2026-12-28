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
