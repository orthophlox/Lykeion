// 본문 번호는 DB와 파일에서 같은 식별자로 쓴다. 입력할 때만 표기 차이를 정리한다.
export function normalizeReference(input) {
  return String(input ?? "").normalize("NFKC").trim()
    .replace(/^(\d+)([A-E])(?=\d*(?:$|[#·.+]))/, (_, page, column) => page + column.toLowerCase())
    .replace(/^(\d+[a-e]\d*)[·.](\d+(?:\+\d+)*)$/, "$1#$2")
    .replace(/^(\d+(?:\.\d+)*)·(\d+(?:\+\d+)*)$/, "$1#$2");
}

// 문장은 절 경계를 넘기도 한다. 시작 문장이 없는 판본 번호만 앞 문장으로 안내한다.
function containing(rows, wanted) {
  if (!/^\d+[a-e]\d*$/.test(wanted)) return undefined;
  const order = (ref) => {
    const match = /^(\d+)([a-e])(\d*)(?=$|[#+])/.exec(ref);
    return match ? (Number(match[1]) * 10 + match[2].charCodeAt(0) - 96) * 1000 + Number(match[3]) : NaN;
  };
  const target = order(wanted);
  if (!(target >= order(rows[0].ref) && target <= order(rows.at(-1).ref))) return undefined;
  return rows.findLast((r) => order(r.ref) <= target);
}

export function findRow(rows, input) {
  const raw = String(input ?? "").trim();
  const query = normalizeReference(raw);
  if (!query || !rows.length) return null;
  // 실제 저장된 식별자와 일치하면 그대로 사용한다.
  const exact = rows.find((r) => r.ref === raw) ?? rows.find((r) => r.ref === query);
  if (exact) return exact;
  const specific = /[#+]/.test(query);
  const book = rows[0].ref.split(".")[0];
  // 명시된 문장/분할 번호는 권 번호가 생략된 경우 외에는 절대로 추정하지 않는다.
  const useBook = /^\d+\./.test(rows[0].ref) && (!specific || /^\d+(?:#\d+)?(?:\+\d+)*$/.test(query));
  for (const wanted of useBook ? [query, `${book}.${query}`] : [query]) {
    const found = rows.find((r) => r.ref === wanted);
    if (found) return found;
    if (specific) continue;
    const broad = rows.find((r) => r.ref.startsWith(`${wanted}#`) || r.ref.startsWith(`${wanted}.`))
      // 쪽 번호: "17"은 17a부터, Bekker의 "1094a"는 1094a1부터 찾는다.
      ?? (/^\d+$/.test(wanted) ? rows.find((r) => new RegExp(`^${wanted}[a-e]`).test(r.ref)) : undefined)
      ?? (/^\d+[a-e]$/.test(wanted) ? rows.find((r) => new RegExp(`^${wanted}\\d`).test(r.ref)) : undefined)
      ?? containing(rows, wanted);
    if (broad) return broad;
  }
  return null;
}
