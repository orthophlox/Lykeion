import { originalIndex } from "./scripts/original-index.mjs";
// 빌드 설정. 배포본에만 CSP(허용한 곳 말고는 불러오거나 접속하지 못하게 하는 규칙)를 넣는다.
import { defineConfig, loadEnv } from "vite";
import { workPages } from "./scripts/work-pages.mjs";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd());
  const url = env.VITE_SUPABASE_URL;
  const ga = env.VITE_GA4_ID?.trim();
  const verification = env.VITE_GOOGLE_SITE_VERIFICATION?.trim();
  if (ga && !/^G-[A-Z0-9]{6,16}$/.test(ga)) throw Error("Invalid VITE_GA4_ID");
  if (verification && !/^[a-zA-Z0-9_-]{16,128}$/.test(verification)) throw Error("Invalid VITE_GOOGLE_SITE_VERIFICATION");
  // 접속은 이 사이트와, 설정한 Supabase 한 곳만 허용한다.
  const connect = ["'self'", url && new URL(url).origin].filter(Boolean).join(" ");
  const csp = `default-src 'self'; img-src 'self' data:; connect-src ${connect}; object-src 'none'; base-uri 'none'; form-action 'self'`;
  return {
    base: "./",
    // 작은 글꼴 조각을 data: 주소로 끼워 넣으면 CSP가 막으므로 모두 파일로 둔다.
    build: { assetsInlineLimit: 0 },
    plugins: [originalIndex(), workPages(), {
      // KOPUB_WEBFONT=off면 KoPub 파일을 배포하지 않고, 방문자 기기에 있는 것만 쓴다 (docs/KOPUB.md).
      name: "kopub-switch",
      enforce: "pre",
      transform: (code, id) => (process.env.KOPUB_WEBFONT === "off" && id.endsWith("/src/style.css")
        ? code.replace(/, url\("[^"]*font-kopubworld[^"]*"\) format\("woff2"\)/g, "")
        : null),
    }, {
      name: "csp",
      apply: "build",
      generateBundle() {
        if (!ga) return;
        const policy = "default-src 'none'; script-src 'self' https://www.googletagmanager.com; connect-src https://*.google-analytics.com https://*.analytics.google.com https://www.googletagmanager.com; img-src https://*.google-analytics.com https://www.googletagmanager.com; base-uri 'none'; form-action 'none'";
        this.emitFile({ type: "asset", fileName: "stats.html", source:
          `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="robots" content="noindex">
          <meta name="referrer" content="no-referrer"><meta http-equiv="Content-Security-Policy" content="${policy}">
          <meta name="measurement" content="${ga}"><title>Ex ArchivO</title><script defer src="./stats.js"></script></head></html>` });
      },
      transformIndexHtml: () => [
        ...(ga ? [{ tag: "meta", attrs: { name: "exarchivo-ga", content: "enabled" } }] : []),
        ...(verification ? [{ tag: "meta", attrs: { name: "google-site-verification", content: verification } }] : []),
        { tag: "meta", attrs: { "http-equiv": "Content-Security-Policy", content: csp }, injectTo: "head-prepend" },
        { tag: "meta", attrs: { name: "referrer", content: "no-referrer" }, injectTo: "head-prepend" },
      ],
    }],
  };
});
