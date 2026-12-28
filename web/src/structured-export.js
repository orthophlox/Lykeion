// Pure serializers for research-oriented structured exports.
export function structuredPassages(rows) {
  return rows.map((row) => ({
    ref: row.ref,
    seq: row.seq,
    speaker: row.speaker ?? "",
    original: row.text,
    translation: row.rev?.body ?? "",
    translation_status: !row.rev ? "untranslated"
      : row.rev.reviewed_at ? "reviewed"
        : row.rev.is_ai ? "ai_draft" : "unreviewed",
  }));
}

export function structuredCsv(work, rows) {
  const cell = (value) => {
    const text = String(value ?? "");
    // CSV를 스프레드시트에서 열 때 사용자 작성 글이 수식으로 실행되지 않게 한다.
    const safe = /^\s*[=+\-@]/.test(text) ? `'${text}` : text;
    return `"${safe.replace(/"/g, '""')}"`;
  };
  const header = ["work_slug", "work_title_ko", "work_title", "author_ko", "author", "lang", "urn",
    "source_url", "license", "ref", "seq", "speaker", "original", "translation", "translation_status"];
  const records = structuredPassages(rows).map((row) => [
    work.slug, work.title_ko, work.title, work.author_ko, work.author, work.lang, work.urn,
    work.source_url, work.license, row.ref, row.seq, row.speaker, row.original, row.translation, row.translation_status,
  ]);
  return [header, ...records].map((record) => record.map(cell).join(",")).join("\r\n");
}

export function structuredJson(work, rows) {
  return JSON.stringify({
    format: "lykeion-passage-export",
    version: 1,
    exported_at: new Date().toISOString(),
    work: {
      slug: work.slug, title_ko: work.title_ko, title: work.title,
      author_ko: work.author_ko, author: work.author, lang: work.lang,
      urn: work.urn, source_url: work.source_url, license: work.license,
    },
    passages: structuredPassages(rows),
  }, null, 2);
}
