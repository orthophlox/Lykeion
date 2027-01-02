// 계정에 system을 저장해도 실제 명암은 각 기기의 환경에 따라 결정한다.
export function setupTheme() {
  const media = matchMedia("(prefers-color-scheme: dark)");
  let value = "system";
  function paint() {
    document.documentElement.dataset.theme = value === "system" ? (media.matches ? "dark" : "light") : value;
  }
  media.addEventListener("change", paint);
  return {
    title: "화면색", default: "system",
    options: [["system", "기기 설정"], ["light", "라이트"], ["dark", "다크"], ["sepia", "세피아"]],
    apply(next) { value = next; paint(); },
  };
}
