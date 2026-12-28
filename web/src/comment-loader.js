// 주석 패널을 닫거나 다시 요청하면 그 전에 시작한 응답은 화면에 적용하지 않는다.
export function createCommentLoader(read, paint, fail) {
  let ticket = 0;
  return {
    cancel() { ticket++; },
    async load() {
      const current = ++ticket;
      try {
        const comments = await read();
        if (current === ticket) paint(comments);
      } catch (error) {
        if (current === ticket) fail(error);
      }
    },
  };
}
