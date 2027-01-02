// 원문 문장 구조를 가늠하는 지표다. 내용의 철학적 난도나 번역 진척도는 반영하지 않는다.
export function analyzeText(rows) {
  let words = 0, long = 0, sentences = 0, pending = false;
  for (const { text } of rows) {
    for (const token of text.normalize("NFC").match(/[\p{L}\p{M}]+|[.!?;;…]+/gu) ?? []) {
      if (/^\p{L}/u.test(token)) {
        words++;
        if (token.replace(/\p{M}/gu, "").length >= 9) long++;
        pending = true;
      } else if (pending) {
        sentences++;
        pending = false;
      }
    }
  }
  if (!words) return null;
  return { words, sentences: sentences + Number(pending), long };
}

export function estimate(stats, speed = 50) {
  if (!stats?.words || !stats.sentences || !(speed > 0)) return null;
  const average = stats.words / stats.sentences;
  const ratio = stats.long / stats.words;
  const score = Number(average >= 16) + Number(average >= 26) + Number(ratio >= .15);
  const level = ["비교적 쉬움", "보통", "어려움", "어려움"][score];
  const minutes = Math.ceil(stats.words / speed);
  const duration = [minutes >= 60 && Math.floor(minutes / 60) + "시간", minutes % 60 && minutes % 60 + "분"].filter(Boolean).join(" ");
  return { level, duration, average: average.toFixed(1), longPercent: Math.round(ratio * 100) };
}

let catalog;
export function estimates() {
  return catalog ??= fetch("./search/reading-estimates.json", { signal: AbortSignal.timeout(5000) }).then(r => {
    if (!r.ok) throw Error();
    return r.json();
  }).catch(() => { catalog = null; return {}; });
}
