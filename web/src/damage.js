// 원문이 손상된 줄 가리기. 본문 표시(views.js)와 목록(damaged.js)·빌드(scripts/damaged.mjs)가 함께 쓴다.
// 기계 판별이라 놓치거나 잘못 잡을 수 있다. 편집자의 보충 괄호 〈 〉 [ ] 는 손상으로 보지 않는다.
export const DAMAGE = {
  corrupt: "본문 훼손(†)",
  gap: "빠진 곳",
  garbled: "글자 깨짐",
  note: "번역 주: 원문 손상",
};

const GAP = /\*\s*\*|\.\s?\.\s?\.|…/;
// 그리스어 낱말에 라틴 글자·숫자가 붙어 있으면 OCR 오류로 본다.
const GARBLED = /[\u0370-\u03ff\u1f00-\u1fff][A-Za-z0-9]|[A-Za-z0-9][\u0370-\u03ff\u1f00-\u1fff]/;
const NOTE = /(원문|본문)[^.]{0,14}(손상|훼손|깨[져진졌]|결락|파손|빠[져진졌])|원문.{0,60}(손상|오류|오식)|의 손상(으로|[.]|$)|결락|판독 불가|OCR/;

export function damageKinds(text, lang, note) {
  const found = [];
  if (text.includes("†")) found.push("corrupt");
  if (GAP.test(text)) found.push("gap");
  if (text.includes("\ufffd") || (lang === "grc" && GARBLED.test(text))) found.push("garbled");
  if (note && NOTE.test(note)) found.push("note");
  return found;
}
