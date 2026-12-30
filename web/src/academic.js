import { h, rowLink } from "./dom.js";

export function academicCitation(work, ref, style, base, date) {
  const author = work.author_ko || work.author;
  const title = work.title_ko || work.title;
  const url = new URL(rowLink(work.slug, ref), base).href;
  const day = new Intl.DateTimeFormat("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }).format(date);
  const mla = new Intl.DateTimeFormat("en-GB", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" }).format(date);
  if (style === "APA") return author + ". (n.d.). " + title + " (" + ref + "). Ex ArchivO. Retrieved " + day + ", from " + url;
  if (style === "MLA") return author + ". " + title + ". Ex ArchivO, " + ref + ", " + url + ". Accessed " + mla + ".";
  if (style === "BibTeX") {
    const esc = str => String(str).replace(/[\\{}%_&#$~^]/g, c => ({
      "\\": "\\textbackslash{}", "~": "\\textasciitilde{}", "^": "\\textasciicircum{}",
    })[c] ?? "\\" + c).replace(/[\r\n]+/g, " ");
    const fields = { author: "{" + esc(author) + "}", title: esc(title), howpublished: "Ex ArchivO",
      note: esc(ref + ", accessed " + day), url };
    return "@misc{" + (work.slug + "-" + ref).replace(/[^a-zA-Z0-9-]/g, "-") + ",\n" +
      Object.entries(fields).map(([k, v]) => "  " + k + " = {" + v + "}").join(",\n") + "\n}";
  }
  return author + ". " + title + ", " + ref + ". Ex ArchivO. Accessed " + day + ". " + url + ".";
}

export function citationTool(work, list) {
  const refs = h("select", { "aria-label": "학술 인용 줄" }, [...list.children].map(el =>
    h("option", { selected: el.classList.contains("target") }, el.dataset.ref)));
  const style = h("select", { "aria-label": "인용 양식" }, ["Chicago", "MLA", "APA", "BibTeX"].map(s => h("option", {}, s)));
  const output = h("textarea", { rows: 5, readonly: true, "aria-label": "서지 인용문" });
  const status = h("span", { role: "status" });
  function update() {
    status.textContent = "";
    output.value = output.defaultValue = academicCitation(work, refs.value, style.value, location.href, new Date());
  }
  refs.onchange = style.onchange = update;
  update();
  return h("details", {}, h("summary", {}, "학술 인용 생성"),
    h("p", { class: "notes" }, "온라인 원전의 서지 초안입니다. 줄 주소는 최신 판을 가리킵니다. 번역 인용은 해당 줄의 인용 버튼에서 기여자와 판을 확인하세요."),
    refs, style, output, h("button", { type: "button", onclick: async () => {
      try { await navigator.clipboard.writeText(output.value); status.textContent = "복사했습니다."; }
      catch { output.select(); status.textContent = "선택한 문장을 직접 복사하세요."; }
    } }, "서지 복사"), status);
}
