// 작품 정리에서 확인된 배열을 기준으로 순서를 저장한다. DB 호출은 순서마다 한 번뿐이다.
export function movedOrder(list, item, step) {
  const from = list.indexOf(item);
  const to = from + step;
  if (from < 0 || Math.abs(step) !== 1 || to < 0 || to >= list.length) return null;
  const next = [...list];
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}

export function createCatalogOrderSaver(setBusy) {
  let busy = false;
  return {
    get busy() { return busy; },
    async move({ list, item, step, persist, paint }) {
      if (busy) return { status: "busy" };
      const next = movedOrder(list, item, step);
      if (!next) return { status: "unchanged" };
      const previous = [...list];
      busy = true;
      setBusy(true);
      try {
        list.splice(0, list.length, ...next);
        paint(list);
        // 미리보기에서는 DB 호출 없이 화면만 바꾼다.
        if (persist) await persist([...next]);
        return { status: persist ? "saved" : "preview" };
      } catch (error) {
        list.splice(0, list.length, ...previous);
        paint(list);
        return { status: "failed", error };
      } finally {
        busy = false;
        setBusy(false);
      }
    },
  };
}
