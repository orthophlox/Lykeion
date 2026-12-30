import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const site = "https://exarchivo.com";
const catalog = new URL("../public/data/index.json", import.meta.url);
const entities = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const escape = (value) => String(value ?? "").replace(/[&<>"']/g, (token) => entities[token]);
const pathFor = (slug) => `/works/${encodeURIComponent(slug)}/`;

function pageHtml({ path, title, summary, parent, content }) {
  const canonical = site + path;
  return `<!doctype html>
<html lang="ko">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escape(title)} | Ex ArchivO</title>
  <meta name="description" content="${escape(summary)}">
  <link rel="canonical" href="${escape(canonical)}">
  <meta property="og:url" content="${escape(canonical)}">
  <meta property="og:title" content="${escape(title)}">
  <meta property="og:description" content="${escape(summary)}">
  <link rel="stylesheet" href="${parent}work.css">
</head>
<body>
  <header><a href="${parent}../" aria-label="Ex ArchivO"><span>E</span>X <span>A</span>RCHIV<span>O</span></a></header>
  <main>${content}</main>
</body>
</html>
`;
}

function workHtml(work) {
  const title = `${work.title_ko || work.title} · ${work.author_ko || work.author}`;
  const language = { grc: "고대 그리스어", lat: "라틴어" }[work.lang] ?? work.lang;
  const details = [
    ["원문 언어", escape(language)],
    ["판본 식별자", escape(work.urn)],
    ["원문 라이선스", escape(work.license)],
    ["원전 출처", /^https:\/\//.test(work.source_url ?? "")
      ? `<a href="${escape(work.source_url)}">원본 판본 보기</a>` : ""],
  ].filter(([, value]) => value).map(([label, value]) => `<dt>${label}</dt><dd>${value}</dd>`).join("");
  return pageHtml({
    path: pathFor(work.slug), title, parent: "../",
    summary: `${title}의 ${language} 원문과 한국어 번역을 Ex ArchivO에서 읽을 수 있습니다.`,
    content: `
    <h1>${escape(work.title_ko || work.title)}</h1>
    <p>${escape(work.author_ko || work.author)} · <cite lang="${escape(work.lang)}">${escape(work.title)}</cite></p>
    <dl>${details}</dl>
    <a class="read" href="../../#/w/${encodeURIComponent(work.slug)}">원문과 번역 읽기</a>
`,
  });
}

const style = `
:root { color-scheme: light dark; font-family: Georgia, "Nanum Myeongjo", serif; }
body { max-width: 42rem; margin: 0 auto; padding: 2rem 1.25rem; line-height: 1.6; }
header a { font-size:1.45rem; letter-spacing:.14em; text-decoration:none; white-space:nowrap; }
header a span { font-size:1.18em; }
header { border-bottom: 1px solid GrayText; padding-bottom: .75rem; }
main { padding-block: 1.25rem; }
h1 { line-height: 1.25; }
dl { margin-block: 2rem; overflow-wrap: anywhere; }
dt { font-weight: bold; }
dd { margin: 0 0 .75rem; }
.read { display: inline-block; padding: .5rem .8rem; border: 1px solid; }
`;

export function workPages() {
  return {
    name: "exarchivo-work-pages",
    apply: "build",
    buildStart() {
      this.addWatchFile(fileURLToPath(catalog));
    },
    generateBundle() {
      const works = JSON.parse(readFileSync(catalog, "utf8"));
      const paths = new Set(["/", "/works/"]);
      const emit = (fileName, source) => this.emitFile({ type: "asset", fileName, source });
      for (const work of works) {
        if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(work.slug)) {
          this.error(`Invalid work slug for static page: ${work.slug}`);
        }
        const path = pathFor(work.slug);
        if (paths.has(path)) this.error(`Duplicate work slug: ${work.slug}`);
        paths.add(path);
        emit(`${path.slice(1)}index.html`, workHtml(work));
      }
      const entries = works.map((work) => `<li><a href="./${encodeURIComponent(work.slug)}/">${escape(work.title_ko || work.title)}</a> · ${escape(work.author_ko || work.author)}</li>`).join("\n");
      emit("works/index.html", pageHtml({
        path: "/works/", title: "작품별 서지", parent: "./",
        summary: "Ex ArchivO에 수록된 고전 원전의 작품, 저자와 판본 정보입니다.",
        content: `<h1>작품별 서지</h1><ul>${entries}</ul>`,
      }));
      emit("works/work.css", style);
      emit("sitemap.xml", '<?xml version="1.0" encoding="UTF-8"?>\n'
        + '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
        + [...paths].map((path) => `  <url><loc>${escape(site + path)}</loc></url>`).join("\n")
        + "\n</urlset>\n");
      emit("robots.txt", `User-agent: *\nSitemap: ${site}/sitemap.xml\n`);
    },
  };
}
