// 화면 입력과 마지막으로 확인된 저장본을 비교한다. 지운 번역도 변경으로 취급한다.
export const changedFields = fields => fields.filter(({ passage, input }) => input.value !== (passage.rev?.body ?? ""));

// 요청을 시작한 순간의 번역·주석·기준 판·수정 이유를 고정한다.
export function snapshotBulkChanges(fields, comment) {
  return changedFields(fields).map(({ passage, input }) => ({
    passage,
    input,
    base: passage.current_revision_id,
    payload: { body: input.value, notes: passage.rev?.notes ?? "", comment },
  }));
}

// 성공한 줄만 저장본을 갱신한다. 실패한 줄의 입력과 기준 판은 그대로 둔다.
export async function saveBulkChanges(changes, write, progress = () => {}) {
  const failed = [];
  let saved = 0;
  for (const [i, change] of changes.entries()) {
    const { passage, input, base, payload } = change;
    progress(i + 1, changes.length);
    try {
      const id = await write(passage.id, base, payload);
      passage.current_revision_id = id;
      passage.rev = { ...passage.rev, body: payload.body };
      input.defaultValue = payload.body;
      saved++;
    } catch (error) {
      failed.push({ passage, error });
    }
  }
  return { saved, failed };
}
