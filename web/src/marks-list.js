// 작품 제목은 부가 정보다. 책갈피 조회 실패는 그대로 알리되 제목 조회 실패는 격리한다.
export async function loadMarkList(listMarks, listWorks) {
  const [marks, works] = await Promise.all([listMarks(), listWorks().catch(() => null)]);
  const title = new Map((works ?? []).map((w) => [w.slug, w.title_ko]));
  return {
    marks, works,
    catalogUnavailable: works === null,
    workName: (slug) => title.get(slug) || slug,
  };
}
