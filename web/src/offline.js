import { allRows } from "./data.js";
import { h, toast } from "./dom.js";
import { structuredTei } from "./structured-export.js";

// Build a standalone, inert document. All catalogue and passage values are text nodes.
function reader(work, rows) {
  const title = work.title_ko || work.title;
  const root = h("html", { lang: "ko" }, h("head", {},
    h("meta", { charset: "utf-8" }),
    h("meta", { "http-equiv": "Content-Security-Policy", content: "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'" }),
    h("meta", { name: "viewport", content: "width=device-width,initial-scale=1" }),
    h("title", {}, title),
    h("style", {}, "html{color-scheme:light dark}body{max-width:42rem;margin:auto;padding:1rem;font:1.15rem/1.8 serif;overflow-wrap:anywhere}article{border-top:1px solid gray}p{white-space:pre-wrap}")),
    h("body", {}, h("main", {}, h("h1", {}, title),
      h("p", {}, work.author_ko, " · Ex ArchivO · ", new Date().toISOString().slice(0,10)),
      h("p", {}, work.source_url, " · ", work.license, " · 번역 CC BY-SA 4.0"),
      h("details", { id: "contents" }, h("summary", {}, "구간 바로가기"),
        h("ol", {}, rows.filter((_, i) => i % 30 === 0).map((row, i) =>
          h("li", {}, h("a", { href: "#line-" + i * 30 }, row.ref + " – " + rows[Math.min(i * 30 + 29, rows.length - 1)].ref))))),
      rows.map((row, i) => h("article", { id: "line-" + i },
        i % 30 === 0 && h("a", { href: "#contents" }, "목차로"), h("h2", {}, row.ref),
        h("p", { lang: work.lang }, row.text),
        row.rev && [h("small", {}, row.rev.reviewed_at ? "검토 완료" : row.rev.is_ai ? "AI 초벌" : "검토 전",
          " · ", row.rev.author?.display_name || row.rev.author_name || ""),
          h("p", {}, row.rev.body)])))));
  return "<!doctype html>\n" + new XMLSerializer().serializeToString(root);
}

export function downloads(slug) {
  const download = (label, format, type, serialize) => h("button", { type: "button", onclick: async e => {
    const button = e.currentTarget;
    button.disabled = true;
    try {
      const {work,rows} = await allRows(slug, { attribution: true });
      const href = URL.createObjectURL(new Blob([serialize(work,rows)], { type }));
      h("a", { href, download: slug + "." + format }).click();
      setTimeout(() => URL.revokeObjectURL(href), 30000);
    } catch { toast("작품 파일을 만들지 못했습니다. 다시 시도하세요."); }
    finally { button.disabled = false; }
  } }, label);
  return h("details", {}, h("summary", {}, "오프라인 읽기·학술 자료"),
    h("p", {}, "HTML은 저장한 시점의 원문과 번역을 인터넷 없이 열 수 있습니다. 개인 기록은 포함하지 않습니다."),
    download("오프라인 HTML 저장", "html", "text/html;charset=utf-8", reader),
    download("작품 전체 TEI XML", "xml", "application/xml", structuredTei), " ",
    h("a", { href: "#/reading/" + encodeURIComponent(slug) }, "참고문헌 RIS·BibTeX 내보내기"));
}
