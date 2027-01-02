"""The Greek Library(CC BY-SA 4.0)의 읽기 파일을 단락으로 만든다. 다른 TEI 원문이 없는 작품에만 쓴다.

sources.json: "repo": "thegreeklibrary", "key": 목록(catalog.json.gz)의 objectKey, "work": 작품 id.
본문은 판본의 권·쪽·행으로 나뉜 구획이다. 행을 이어 문장으로 나누고, 문장이 시작하는 행을 ref로 쓴다.
"verse"면 행 하나가 단락 하나다.
"""
import gzip
import json
import re
import urllib.request

BASE = "https://gitlab.lisn.upsaclay.fr/api/v4/projects/1918/packages/generic/corpus/1/"
GREEK = r"[\u0370-\u03ff\u1f00-\u1fff]"


def url(source):
    return f"https://thegreeklibrary.pages.lisn.upsaclay.fr/works/{source['work']}/"


def label(section):
    """"Level-Y 12" -> "12". 번호가 아닌 구획 이름(Local-Unmapped, 제목 등)은 ref에 넣지 않는다."""
    match = re.fullmatch(r"(?:Level-\S+ ?̅?|Poem|Book|Fragment) (\S+)", section.get("label") or "")
    return match.group(1) if match else ""


def leaves(sections, path=()):
    for section in sections:
        here = (*path, label(section)) if label(section) else path
        for number, block in enumerate(section.get("blocks") or [], 1):
            ref = ".".join((*here, str(block["ref"]))) if block.get("ref") else ".".join(here)
            yield ref or str(number), block.get("text", "")
        yield from leaves(section.get("children") or [], here)


def clean_lines(found):
    """{…}로 싼 제목을 빼고(여러 행에 걸칠 수 있다), 편집자의 홑화살괄호는 ⟨⟩로 바꾼다."""
    depth = 0
    for ref, text in found:
        kept = ""
        for char in text:
            depth += (char == "{") - (char == "}")
            if depth <= 0 and char not in "{}":
                kept += char
        kept = " ".join(kept.replace("<", "⟨").replace(">", "⟩").split())
        if re.search(GREEK, kept):
            yield ref, kept


def keep_brackets(pieces, whole):
    """출전 표시 "[Pl. Tim. 34 c]"의 마침표에서 끊긴 조각을 다시 잇는다."""
    joined, at, start = [], 0, None
    for piece in pieces:
        begin = whole.index(piece, at)
        at = begin + len(piece)
        start = begin if start is None else start
        if whole[start:at].count("[") <= whole[start:at].count("]") or at - start > 600:
            joined.append(whole[start:at])
            start = None
    if start is not None:
        joined.append(whole[start:at])
    return joined


def sentences(lines, split):
    whole, starts = "", []
    for ref, text in lines:
        if re.search(rf"{GREEK}-$", whole):
            whole = whole[:-1]  # 행 끝에서 끊긴 낱말
        elif whole:
            whole += " "
        starts.append((len(whole), ref))
        whole += re.sub(rf"({GREEK})- (?={GREEK})", r"\1", text)
    at, line, counts, passages = 0, 0, {}, []
    for sentence in keep_brackets(split(whole, "grc") if whole else [], whole):
        at = whole.index(sentence, at)
        while line + 1 < len(starts) and starts[line + 1][0] <= at:
            line += 1
        ref = starts[line][1]
        counts[ref] = counts.get(ref, 0) + 1
        passages.append((f"{ref}#{counts[ref]}", sentence))
        at += len(sentence)
    return passages


def parse(data, source, split):
    lines = list(clean_lines(leaves(data["sections"])))
    if source.get("verse"):
        counts = {}
        found = []
        for ref, text in lines:
            counts[ref] = counts.get(ref, 0) + 1
            found.append((ref if counts[ref] == 1 else f"{ref}#{counts[ref]}", text))
    else:
        found = sentences(lines, split)
    return [{"ref": ref, "seq": seq, "text": text} for seq, (ref, text) in enumerate(found, 1)]


def read(source, split):
    with urllib.request.urlopen(BASE + source["key"] + ".gz", timeout=300) as response:
        data = json.loads(gzip.decompress(response.read()))
    return parse(data, source, split)
