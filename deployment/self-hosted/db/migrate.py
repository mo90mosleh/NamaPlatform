#!/usr/bin/env python3
"""Emit a locked, atomic psql migration with ordered, immutable checksums."""
import hashlib
import re
from pathlib import Path

here = Path(__file__).resolve().parent
repo = here.parents[2]
paths = (here / "migrations.txt").read_text().splitlines()
if len(paths) != len(set(paths)):
    raise SystemExit("Duplicate migration path")
entries = []
for number, path in enumerate(paths, 1):
    if not re.fullmatch(r"[\w./-]+\.sql", path) or ".." in Path(path).parts:
        raise SystemExit("Invalid migration path")
    data = (repo / path).read_bytes()
    source = data.decode()
    wrappers = list(re.finditer(r"(?im)^(BEGIN|COMMIT);[ \t]*$", source))
    if wrappers:
        start, end = wrappers if len(wrappers) == 2 else (None, None)
        if (not start or start.group(1).lower() != "begin" or end.group(1).lower() != "commit"
                or any(line.strip() and not line.startswith("--") for line in source[:start.start()].splitlines())
                or source[end.end():].strip()):
            raise SystemExit(f"Unexpected transaction boundaries: {path}")
        source = source[start.end():end.start()]
    entries.append((number, path, hashlib.sha256(data).hexdigest(), source))

print(r"""
\set ON_ERROR_STOP on
begin;
select pg_advisory_xact_lock(761911303);
select 1 / count(*)::integer from nama_instance.identity
where instance_id=:'instance'::uuid and organization_id=:'organization'::uuid and deployment_id=:'deployment';
do $$
begin
  if to_regnamespace('nama_migrations') is null and
     (to_regnamespace('nama_commercial') is not null or to_regclass('public.organizations') is not null)
  then raise exception 'Application schema exists without an installation migration ledger'; end if;
end $$;
create schema if not exists nama_migrations;
revoke all on schema nama_migrations from public;
create table if not exists nama_migrations.applied(
  ordinal integer primary key, path text not null unique, sha256 text not null,
  applied_at timestamptz not null default now()
);
create temporary table expected(ordinal integer, path text, sha256 text) on commit drop;
""")
for number, path, digest, _ in entries:
    print(f"insert into expected values ({number}, '{path}', '{digest}');")
print("""
do $$
begin
  if exists(select from nama_migrations.applied a
            where not exists(select from expected e
              where (a.ordinal,a.path,a.sha256)=(e.ordinal,e.path,e.sha256)))
     or exists(select from expected e where e.ordinal < (select max(ordinal) from nama_migrations.applied)
       and not exists(select from nama_migrations.applied a where a.ordinal=e.ordinal))
  then raise exception 'Migration history differs from the ordered manifest'; end if;
end $$;
""")
for number, path, digest, source in entries:
    print(f"select not exists(select from nama_migrations.applied where ordinal={number}) as pending \\gset")
    print(f"\\if :pending\n\\echo Applying {path}\n{source}")
    print(f"insert into nama_migrations.applied(ordinal,path,sha256) values({number},'{path}','{digest}');")
    print("\\endif")
print("commit;")
