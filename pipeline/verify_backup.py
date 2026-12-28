"""Validate the structure and referential integrity of translation backups.

This checks backup files before the scheduled workflow commits them. It does not
replace a periodic restore into a disposable Supabase project.
"""
import argparse
import json
from pathlib import Path


def verify_file(path):
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, UnicodeError, json.JSONDecodeError) as error:
        raise ValueError(f"{path}: JSON을 읽을 수 없습니다: {error}") from error
    if not isinstance(data, dict):
        raise ValueError(f"{path}: 최상위 값은 객체여야 합니다")
    slug = data.get("slug")
    if not isinstance(slug, str) or not slug or slug != path.stem:
        raise ValueError(f"{path}: slug가 파일 이름과 일치하지 않습니다")
    passages = data.get("passages")
    if not isinstance(passages, list):
        raise ValueError(f"{path}: passages가 배열이 아닙니다")

    refs, total_revisions = set(), 0
    for index, passage in enumerate(passages):
        where = f"{path}: passages[{index}]"
        if not isinstance(passage, dict):
            raise ValueError(f"{where}: 객체가 아닙니다")
        ref = passage.get("ref")
        if not isinstance(ref, str) or not ref:
            raise ValueError(f"{where}: ref가 비어 있습니다")
        if ref in refs:
            raise ValueError(f"{where}: 중복 ref {ref}")
        refs.add(ref)
        revisions = passage.get("revisions")
        if not isinstance(revisions, list):
            raise ValueError(f"{where}: revisions가 배열이 아닙니다")
        ids = set()
        for rev_index, revision in enumerate(revisions):
            rev_where = f"{where}.revisions[{rev_index}]"
            if not isinstance(revision, dict):
                raise ValueError(f"{rev_where}: 객체가 아닙니다")
            revision_id = revision.get("id")
            if type(revision_id) is not int or revision_id < 1:
                raise ValueError(f"{rev_where}: 올바른 revision id가 없습니다")
            if revision_id in ids:
                raise ValueError(f"{rev_where}: 중복 revision id {revision_id}")
            ids.add(revision_id)
            if not isinstance(revision.get("body"), str):
                raise ValueError(f"{rev_where}: body가 문자열이 아닙니다")
            total_revisions += 1
        # 구형 백업은 current가 없을 수 있다. restore.current_of()와 같은 규칙으로
        # 마지막 판을 현재 판으로 간주하고, 명시된 current만 엄격히 검사한다.
        if "current" in passage:
            current = passage["current"]
            if current is not None and (type(current) is not int or current not in ids):
                raise ValueError(f"{where}: current가 올바른 revision id를 가리키지 않습니다")

    for key in ("resources", "sections", "lines"):
        if key in data and not isinstance(data[key], list):
            raise ValueError(f"{path}: {key}가 배열이 아닙니다")
    return len(passages), total_revisions


def verify_directory(directory):
    paths = sorted(Path(directory).glob("*.json"))
    if not paths:
        raise ValueError(f"{directory}: 검증할 번역 백업 파일이 없습니다")
    passages = revisions = 0
    for path in paths:
        rows, history = verify_file(path)
        passages += rows
        revisions += history
    return len(paths), passages, revisions


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--directory", type=Path, default=Path(__file__).resolve().parent.parent / "translations")
    args = parser.parse_args()
    files, passages, revisions = verify_directory(args.directory)
    print(f"백업 검증 통과: 작품 {files}편, 원문 행 {passages:,}개, 수정 이력 {revisions:,}건")


if __name__ == "__main__":
    main()
