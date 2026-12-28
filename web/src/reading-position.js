// 행 보기와 문단 보기에서 같은 실제 문장 식별자를 보존한다.
export const paragraphLink = (slug, ref) => `#/read/${encodeURIComponent(slug)}${ref ? "/at/" + encodeURIComponent(ref) : ""}`;

export function paragraphGroups(rows) {
  const groups = [];
  for (const row of rows) {
    // Bekker 번호는 5행마다 바뀌므로 문단은 쪽·단으로 묶는다.
    const place = row.ref.split("#")[0].replace(/^(\d+[ab])\d+$/, "$1");
    if (groups.at(-1)?.place !== place) groups.push({ place, rows: [] });
    groups.at(-1).rows.push(row);
  }
  return groups;
}

// 현재 보이는 문단/행을 찾고, 바로 온 문단이면 첫 줄 대신 정확한 문장 번호를 쓴다.
// 상단 설정을 열기 위해 화면 위로 돌아왔을 때는 현재 주소의 명시적 대상도 보존한다.
export function readingReference(elements, viewportHeight, preferAnchor = false) {
  const items = [...elements];
  const target = items.find(element => element.classList.contains("target"));
  const ref = element => element?.dataset.anchorRef ?? element?.dataset.ref ?? null;
  if (target) {
    if (preferAnchor) return ref(target);
    const rect = target.getBoundingClientRect();
    if (rect.bottom > 40 && rect.top < viewportHeight) return ref(target);
  }
  return ref(items.find(element => element.getBoundingClientRect().bottom > 40) ?? items.at(-1));
}
