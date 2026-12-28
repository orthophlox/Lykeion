// Cloudflare Workers Free 정적 자산 사전 점검. 업로드하거나 계정에 접속하지 않는다.
import { readdir, stat } from "node:fs/promises";
import { resolve, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

export const FREE_LIMITS = Object.freeze({ maxFiles: 20_000, maxBytes: 25 * 1024 * 1024 });

export async function inspectAssets(root, { requireLexicon = false, ...limits } = {}) {
  const { maxFiles, maxBytes } = { ...FREE_LIMITS, ...limits };
  const errors = [];
  const files = [];
  const base = resolve(root);
  async function visit(dir) {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      const name = relative(base, path).split(sep).join("/");
      if (entry.isSymbolicLink()) {
        errors.push(`심볼릭 링크는 배포할 수 없습니다: ${name}`);
        continue;
      }
      if (entry.isDirectory()) { await visit(path); continue; }
      if (!entry.isFile()) {
        errors.push(`일반 파일이 아닌 항목: ${name}`);
        continue;
      }
      const { size } = await stat(path);
      files.push({ name, size });
      if (size > maxBytes) errors.push(`개별 파일 한도 초과: ${name} (${size} bytes; 최대 ${maxBytes} bytes)`);
      if (name.split("/").some((part) => part === ".env" || part.startsWith(".env."))) {
        errors.push(`환경 변수 파일이 배포 산출물에 포함되어 있습니다: ${name}`);
      }
    }
  }
  await visit(base);
  if (files.length > maxFiles) errors.push(`파일 개수 한도 초과: ${files.length}개 (최대 ${maxFiles}개)`);
  const names = new Set(files.map(({ name }) => name));
  for (const required of ["index.html", "data/index.json"]) {
    if (!names.has(required)) errors.push(`필수 파일 없음: ${required}`);
  }
  if (![...names].some((name) => /^assets\/[^/]+\.js$/.test(name))) errors.push("Vite JavaScript 빌드 파일 없음");
  if (requireLexicon && ![...names].some((name) => name.startsWith("data/lex/") && name.endsWith(".json.gz"))) {
    errors.push("사전·형태 분석 생성 파일 없음: pipeline/lexicon.py를 실행한 뒤 다시 빌드하세요.");
  }
  const largest = files.sort((a, b) => b.size - a.size || a.name.localeCompare(b.name)).slice(0, 5);
  return { count: files.length, totalBytes: files.reduce((sum, f) => sum + f.size, 0), largest, errors };
}

async function main() {
  const args = process.argv.slice(2);
  const unknown = args.filter((arg) => arg.startsWith("-") && arg !== "--require-lexicon");
  const paths = args.filter((arg) => !arg.startsWith("-"));
  if (unknown.length || paths.length > 1) throw new Error("사용법: node web/scripts/check-static-assets.mjs [빌드 경로] [--require-lexicon]");
  const root = paths[0] ?? fileURLToPath(new URL("../dist", import.meta.url));
  const result = await inspectAssets(root, { requireLexicon: args.includes("--require-lexicon") });
  console.log(`정적 파일 ${result.count}개 / ${(result.totalBytes / 1024 ** 2).toFixed(2)} MiB`);
  console.log("큰 파일:", result.largest.map((f) => `${f.name} (${(f.size / 1024 ** 2).toFixed(2)} MiB)`).join("\n"));
  for (const error of result.errors) console.error(error);
  if (result.errors.length) process.exitCode = 1;
  else console.log("Cloudflare Workers Free 정적 파일 한도 및 필수 파일 사전 점검 통과");
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => { console.error(error.message); process.exitCode = 1; });
}
