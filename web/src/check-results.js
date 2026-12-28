// 표기집의 피할 표기를 찾아 줄별로 묶는다. 원문이나 번역문을 바꾸지 않는다.
export const variants = (term) => [...new Set((term.avoid ?? "").split(",").map(v => v.trim()).filter(v => v && v !== term.korean))];

// 바른 표기를 먼저 지워, "아킬"을 피하라고 했을 때 "아킬레우스"가 걸리지 않게 한다.
const matches = (body, term, avoided) => {
  const text = term.korean ? body.split(term.korean).join(" ") : body;
  return avoided.filter(v => text.includes(v));
};
export const misused = (body, term) => matches(body, term, variants(term));

export function termIssues(rows, wanted) {
  const found = [];
  const rules = wanted.map(term => ({ term, avoided: variants(term) })).filter(rule => rule.avoided.length);
  for (const row of rows) {
    if (typeof row.rev?.body !== "string") continue;
    const issues = rules.flatMap(({ term, avoided }) => {
      const bad = matches(row.rev.body, term, avoided);
      return bad.length ? [{ term, bad }] : [];
    });
    if (issues.length) found.push({ row, issues });
  }
  return found;
}

// 이전 작품의 응답(성공·실패 모두)이 현재 선택한 작품을 덮어쓰지 않는다.
export function createTermCheck(read, paint) {
  let ticket = 0;
  return async function run(work, terms) {
    const current = ++ticket;
    const wanted = terms.filter(term => term.lang === work.lang && variants(term).length);
    paint({ status: "loading", work });
    try {
      const rows = wanted.length ? (await read(work.slug)).rows : [];
      if (current !== ticket) return;
      const found = termIssues(rows, wanted);
      paint({ status: "ready", work, wanted, found });
    } catch (error) {
      if (current === ticket) paint({ status: "failed", work, error });
    }
  };
}
