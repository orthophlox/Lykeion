import { resourceUrl } from "./resource-format.js";

// 줄바꿈이나 제어 문자가 RIS에서 별도 태그로 해석되지 않게 한다.
const oneLine = (value) => String(value ?? "").replace(/[\u0000-\u001f\u007f]+/g, " ").trim();

export function resourceRis(resources) {
  const records = resources.map((resource) => {
    const translation = resource.kind === "translation";
    const tags = [
      ["TY", translation ? "BOOK" : "GEN"],
      ["TI", resource.title],
      [translation ? "A4" : "AU", resource.author],
      ["PB", resource.publisher],
      ["PY", resource.year],
      ["SN", resource.isbn],
      ["UR", resourceUrl(resource.url)?.href],
      ["N1", resource.note],
    ];
    const fields = tags.flatMap(([tag, text]) => {
      const value = oneLine(text);
      return value ? [`${tag}  - ${value}`] : [];
    });
    return [...fields, "ER  - "].join("\r\n");
  });
  return records.length ? `${records.join("\r\n\r\n")}\r\n` : "";
}

const texSpecial = { "\\": "\\textbackslash{}", "~": "\\textasciitilde{}", "^": "\\textasciicircum{}" };
const texValue = (value) => oneLine(value).replace(/[\\{}%&#_$~^]/g, (character) => texSpecial[character] ?? `\\${character}`);

export function resourceBibtex(resources) {
  const keys = new Map();
  const records = resources.map((resource) => {
    const translation = resource.kind === "translation";
    const tags = [
      ["title", resource.title],
      [translation ? "translator" : "author", resource.author],
      ["publisher", resource.publisher],
      ["year", resource.year],
      ["isbn", resource.isbn],
      ["url", resourceUrl(resource.url)?.href],
      ["note", resource.note],
    ];
    const fields = tags.flatMap(([tag, text]) => {
      const value = texValue(text);
      return value ? [`  ${tag} = {${value}}`] : [];
    });
    // 한 항목을 따로 받거나 선별해서 받아도 같은 서지에는 같은 기본 키를 쓴다.
    let hash = 2166136261;
    for (const character of fields.join("\n")) {
      hash = Math.imul(hash ^ character.codePointAt(0), 16777619);
    }
    const key = `exarchivo-ref-${(hash >>> 0).toString(16)}`;
    const count = (keys.get(key) ?? 0) + 1;
    keys.set(key, count);
    return `@${translation ? "book" : "misc"}{${count === 1 ? key : `${key}-${count}`},\n${fields.join(",\n")}\n}`;
  });
  return records.length ? `${records.join("\n\n")}\n` : "";
}
