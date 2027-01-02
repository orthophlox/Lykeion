"""Open Greek Corpus(CC BY-SA 4.0)의 JSONL을 단락으로 만든다. TEI 원문이 없는 작품에만 쓴다.

sources.json: "repo": "open-greek/open-greek-corpus", "commit", "file"(data/corpus/<file>.jsonl).
"volumes"가 있으면 인쇄본을 글자 인식한 글(Diehl판 『티마이오스 주석』)이다. 권별 본문 쪽만 남기고
머리글·비평 장치를 걷어낸다. 난외주와 색인은 본문 쪽 범위 밖이라 빠진다.
"""
import json
import re
import urllib.request

GREEK = r"[\u0370-\u03ff\u1f00-\u1fff]"


def url(source):
    return f"https://raw.githubusercontent.com/{source['repo']}/{source['commit']}/data/corpus/{source['file']}.jsonl"


def clean_wiki(text):
    return " ".join(re.sub(r"\{\{[^{}|]*\||\{\{|\}\}", "", text).split())


def clean_notes(text):
    """OCR 글에 <note>로 섞여 든 난외 글자를 지운다. 닫는 표시가 없으면 표시만 지운다."""
    return re.sub(r"</?note>", "", re.sub(r"<note>.*</note>", " ", text, flags=re.S))


def greek_column(text):
    """그리스어·라틴어 대역판을 글자 인식한 글에서 라틴어 단의 조각, 단 구분선, 행 번호를 뺀다."""
    text = text.replace("Tà ", "Τὰ ")  # Τ를 라틴 글자로 읽은 것
    return " ".join(word for word in text.split()
                    if re.search(GREEK, word) or not re.search(r"[A-Za-z|0-9]", word))


def is_apparatus(line):
    """쪽 아래 비평 장치: 행 번호로 시작하거나 라틴 글자 낱말(사본 기호·약어)이 둘 이상 섞인 줄."""
    body = re.sub(r"^[A-E] ", "", line)  # 여백의 Stephanus 절 문자
    latin = re.findall(r"(?<![\w’])[A-Za-z]+\.?(?![\w’])", re.sub(r"\[[^\]]*\]", "", body))
    if re.match(r"\d+s{0,2} ", body):
        return True
    return len(latin) >= 2 or len(re.findall(r"[A-Za-z]", body)) > len(re.findall(GREEK, body))


def page_lines(rows, volumes):
    """(권, 쪽, 글) 목록. locus는 ..._v1_0054.12 (권, 스캔 쪽, 쪽 안의 줄)."""
    found = []
    for row in rows:
        match = re.search(r"_v(\d+)_(\d+)\.(\d+)$", row["locus"])
        volume, page, line = (int(x) for x in match.groups())
        first, last = volumes[str(volume)]
        text = " ".join(row["text"].split())
        if not first <= page <= last or re.search(r"Π?ΡΟΚΛ\S* ?(ΕΙΣ|ΔΙ)|^ΕΙΣ ΤΟΝ ΤΙΜΑΙΟΝ|^ΒΙΒΛΙΟΝ ", text):
            continue
        if not is_apparatus(text):
            found.append((volume, page, line, re.sub(r"^[A-E] ", "", text)))
    return [(v, p, text) for v, p, _, text in sorted(found)]


def sentences(lines, split):
    """쪽을 넘어 이어지는 문장을 잇고 나눈다. ref는 "문장이 시작하는 권.쪽#순번"."""
    volumes = {}
    for volume, page, text in lines:
        volumes.setdefault(volume, []).append((f"{volume}.{page}", text))
    passages = []
    for parts in volumes.values():
        whole, starts = "", []
        for label, text in parts:
            if re.search(rf"{GREEK}-$", whole):
                whole = whole[:-1]  # 줄 끝에서 끊긴 낱말
            elif whole:
                whole += " "
            starts.append((len(whole), label))
            whole += re.sub(rf"({GREEK})- ?(?={GREEK})", r"\1", text)
        at, counts = 0, {}
        for sentence in split(whole, "grc"):
            at = whole.index(sentence, at)
            label = [name for offset, name in starts if offset <= at][-1]
            counts[label] = counts.get(label, 0) + 1
            passages.append((f"{label}#{counts[label]}", sentence))
            at += len(sentence)
    return passages


def parse(rows, source, split):
    if source.get("volumes"):
        found = sentences(page_lines(rows, source["volumes"]), split)
    else:  # 명제 번호가 인용 단위. 제목 줄(t)은 뺀다.
        found = []
        for row in rows:
            locus = row["locus"]
            if locus.split(".")[-1] == "t":
                continue
            text = clean_notes(clean_wiki(row["text"]))
            if source.get("bilingual"):
                text = greek_column(text)
            for pattern in source.get("drop_text", []):  # 본문 사이에 통째로 끼어든 편집 주
                text = re.sub(pattern, " ", text, flags=re.S)
            parts = split(" ".join(text.split()), "grc")
            found += [(locus if len(parts) == 1 else f"{locus}#{i}", text) for i, text in enumerate(parts, 1)]
    return [{"ref": ref, "seq": seq, "text": text} for seq, (ref, text) in enumerate(found, 1)]


def read(source, split):
    with urllib.request.urlopen(url(source), timeout=120) as response:
        rows = [json.loads(line) for line in response.read().decode().splitlines() if line]
    return parse(rows, source, split)
