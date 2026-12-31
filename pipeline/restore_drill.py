"""Exercise the production restore functions only in a dedicated local test database."""
import json
import os
from pathlib import Path
import subprocess
from verify_backup import verify_directory

ROOT = Path(__file__).resolve().parents[1]


def literal(data):
    # Pass untrusted backup values as hex, never as SQL or psql commands.
    encoded = json.dumps(data, ensure_ascii=False).encode().hex()
    return f"convert_from(decode('{encoded}','hex'),'UTF8')::jsonb"


CHECK = """
do $drill$
declare
  item jsonb := PAYLOAD;
  current_id bigint := (item->>'current')::bigint;
  expected jsonb;
  got jsonb;
  pid bigint;
begin
  insert into public.passages(work_slug,ref,seq,text)
    values ('drill',item->>'key',1,'복원 검증용 원문') returning id into pid;
  if not public.restore_history('drill', item->>'key',item->'revisions',current_id,item->'comments')
    then raise exception 'restore failed'; end if;
  select jsonb_agg(jsonb_build_array(r->>'body',r->'source_at_save') order by (r->>'id')::bigint)
    into expected from jsonb_array_elements(item->'revisions') r;
  select jsonb_agg(jsonb_build_array(body,source_at_save) order by id)
    into got from public.revisions where passage_id=pid;
  if got is distinct from expected or
    (select count(*) from public.comments where passage_id=pid)<>jsonb_array_length(item->'comments') or
    (select r.body from public.passages p left join public.revisions r on p.current_revision_id=r.id where p.id=pid)
    is distinct from (select r->>'body' from jsonb_array_elements(item->'revisions') r where (r->>'id')::bigint=current_id)
    then raise exception 'history mismatch'; end if;
end $drill$;
"""


def drill(root):
    directory = root / "translations"
    count, _, _ = verify_directory(directory)
    commands = ["begin;", "insert into public.works(slug,urn,lang,author,author_ko,title,title_ko,source_url,license) values ('drill','drill','lat','','','','','','');"]
    tested = 0
    for path in sorted(directory.glob("*.json")):
        rows = json.loads(path.read_text(encoding="utf-8"))["passages"]
        # Include the most complex histories in every work, bounding the weekly job.
        rows = [r for r in rows if r["revisions"] or r.get("comments")]
        rows.sort(key=lambda r: len(r["revisions"]) + len(r.get("comments", [])), reverse=True)
        for row in rows[:30]:
            row.setdefault("current", max((r["id"] for r in row["revisions"]), default=None))
            row.setdefault("comments", [])
            tested += 1
            row["key"] = str(tested)
            commands.append(CHECK.replace("PAYLOAD", literal(row)))
    if not tested:
        raise ValueError("복원할 번역 이력이 없습니다.")
    wiki = root / "wiki/public.json"
    if wiki.exists():
        data = json.loads(wiki.read_text(encoding="utf-8"))
        commands.append("select public.wiki_restore(" + literal(data) + ");")
        commands.append(f"""do $$ begin
          if (select count(*) from public.wiki_versions) <> {len(data["versions"])}
          or (select count(*) from public.wiki_notes) <> {len(data["discussion"])}
          then raise exception 'wiki count mismatch'; end if;
        end $$;""")
    commands.append("rollback;")
    host = os.environ.get("PGHOST", "")
    if host not in ("localhost", "127.0.0.1") and not host.startswith("/"):
        raise ValueError("로컬 PostgreSQL만 허용합니다.")
    subprocess.run(["psql", "-Xq", "-h", host, "-d", "exarchivo_drill", "-v", "ON_ERROR_STOP=1"],
                   input="\n".join(commands), text=True, check=True)
    print(f"복원 검증 통과 · 구조 검사 {count}편 · 이력 복원 {tested}줄 · 위키 {'검증 완료' if wiki.exists() else '파일 없음'}")


if __name__ == "__main__":
    drill(ROOT)
