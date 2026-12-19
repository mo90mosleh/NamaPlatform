#!/usr/bin/env python3
"""Read-only source backup and local-only restore rehearsal. Python 3.9+, PG 17."""
import argparse
import contextlib
import datetime as dt
import getpass
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import uuid

HERE = Path(__file__).resolve().parent
PROJECTS = {"demo": "fntidoyddwhwncplocno", "rassan": "oozwypufxjkpamkdygjm"}
REAL_ORG = "8847c22d-0282-5b07-80b1-d34bc41a4efa"
EXCLUDED_ORG = "a0000000-0000-4000-8000-000000000001"
IMAGE = "postgres:17"
class Failure(Exception):
    pass

def stamp():
    return dt.datetime.now(dt.timezone.utc).isoformat()

def write_json(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

def in_worktree(path):
    for parent in (path,*path.parents):
        marker=parent/".git"
        if marker.is_dir() and (marker/"HEAD").is_file():
            return True
        if marker.is_file() and marker.read_text(errors="ignore").startswith("gitdir:"):
            return True
    return False

def private_dir(path):
    path=path.resolve()
    if in_worktree(path):
        raise Failure("Private artifacts must remain outside Git worktrees.")
    path.mkdir(parents=True, exist_ok=False, mode=0o700)
    if os.name == "nt":
        # Restrict the directory before any secret is written. SID avoids localized account names.
        who = subprocess.run(["whoami", "/user", "/fo", "csv", "/nh"], capture_output=True, check=True, text=True)
        sid = re.search(r"S-1-[0-9-]+", who.stdout)
        if not sid:
            raise Failure("Cannot determine Windows account SID.")
        subprocess.run(["icacls", str(path), "/inheritance:r", "/grant:r", sid[0]+":(OI)(CI)F"],
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True)
    else:
        path.chmod(0o700)

def pgpass(value):
    if any(c in value for c in "\r\n\x00"):
        raise Failure("Connection values cannot contain line breaks or NUL.")
    return value.replace("\\", "\\\\").replace(":", "\\:")

@contextlib.contextmanager
def credentials(host, port, user, database, password):
    root = Path(tempfile.mkdtemp(prefix="nama-db-"))
    try:
        # mkdtemp is private on POSIX. On Windows apply ACL before writing.
        root.rmdir()
        private_dir(root)
        file = root/"pgpass"
        file.write_text(":".join(pgpass(str(v)) for v in (host,port,database,user,password))+"\n", encoding="utf-8")
        if os.name != "nt":
            file.chmod(0o600)
        yield root
    finally:
        shutil.rmtree(root, ignore_errors=True)

def checked_process(command, *, env=None, data=None, output=None, private_error=None):
    """No connection/password/SQL command is echoed. Errors stay private to caller."""
    with contextlib.ExitStack() as stack:
        source=stack.enter_context(data.open("rb")) if isinstance(data,Path) else None
        options={"stdin":source} if source else {"input":data}
        result = subprocess.run(command, env=env, **options,
                                stdout=subprocess.PIPE if output is None else output, stderr=subprocess.PIPE)
    if result.returncode:
        if private_error is not None:
            private_error.write_bytes(result.stderr)
            if os.name != "nt":
                private_error.chmod(0o600)
        # Classify, never echo: stderr may contain credentials, SQL or row values.
        raw=result.stderr.lower()
        for token,message in [
            (b"password authentication failed","Database authentication failed."),
            (b"certificate","TLS certificate verification failed."),
            (b"could not translate host name","Database hostname resolution failed."),
            (b"permission denied","Database/filesystem privileges are insufficient for this phase."),
            (b"extension","A required PostgreSQL extension is unavailable."),
            (b"role","A required pre-existing database role may be missing.")]:
            if token in raw:
                raise Failure(message)
        raise Failure("Database tool failed. No success is recorded. Check prerequisites for the manifest phase.")
    return result.stdout or b""

class Client:
    def __init__(self, *, host, port, user, database, secret, engine="docker", ca=None):
        self.engine, self.secret = engine, secret
        self.env = {k:v for k,v in os.environ.items() if not k.startswith("PG")}
        self.values = dict(PGHOST=host, PGPORT=str(port), PGUSER=user, PGDATABASE=database,
                           PGSSLMODE="verify-full", PGSSLROOTCERT="system", PGCONNECT_TIMEOUT="15",
                           PGOPTIONS="-c default_transaction_read_only=on -c statement_timeout=0")
        self.ca = Path(ca).resolve() if ca else None
        if self.ca and not self.ca.is_file():
            raise Failure("CA file not found.")

    def command(self, tool, args):
        if self.engine == "native":
            self.env.update(self.values, PGPASSFILE=str(self.secret/"pgpass"))
            if self.ca:
                self.env["PGSSLROOTCERT"] = str(self.ca)
            return [tool] + args
        cmd = ["docker", "run", "--pull=never", "--rm", "-i", "--mount",
               "type=bind,src="+str(self.secret)+",dst=/run/nama-secret,readonly"]
        for key,value in self.values.items():
            cmd += ["--env", key+"="+value]
        if self.ca:
            cmd += ["--mount","type=bind,src="+str(self.ca)+",dst=/run/nama-ca.pem,readonly",
                    "--env","PGSSLROOTCERT=/run/nama-ca.pem"]
        # Mounted files on Windows may not have a POSIX 0600 mode. Copy privately inside container.
        cmd += [IMAGE, "sh", "-ec",
                'umask 077; cat /run/nama-secret/pgpass > /tmp/nama-pgpass; '
                'export PGPASSFILE=/tmp/nama-pgpass; exec "$@"', "nama", tool] + args
        return cmd

    def run(self, tool, args, data=None, output=None):
        return checked_process(self.command(tool,args), env=self.env, data=data, output=output)

    def sql(self, sql, snapshot=None):
        prefix = ("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY; SET TRANSACTION SNAPSHOT '"
                  + snapshot + "';") if snapshot else "BEGIN READ ONLY;"
        result = self.run("psql", ["-X","-qAt","-v","ON_ERROR_STOP=1","--no-password"],
                          data=(prefix+sql+";COMMIT;").encode())
        return result.decode("utf-8").strip()

    def version(self):
        value = self.run("pg_dump", ["--version"]).decode()
        if not re.search(r"PostgreSQL\) 17\.", value):
            raise Failure("PostgreSQL 17 client tools are required.")
        return value.strip()

    @contextlib.contextmanager
    def snapshot(self):
        process = subprocess.Popen(self.command("psql",["-X","-qAt","-v","ON_ERROR_STOP=1","--no-password"]),
                                   env=self.env, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                   stderr=subprocess.DEVNULL)
        try:
            process.stdin.write(b"BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY; SELECT pg_export_snapshot();\n")
            process.stdin.flush()
            value = process.stdout.readline().decode().strip()
            if not re.fullmatch(r"[A-Fa-f0-9]+-[A-Fa-f0-9]+-[0-9]+",value):
                raise Failure("Cannot hold a consistent read-only snapshot.")
            yield value
            process.stdin.write(b"ROLLBACK;\n")
            process.stdin.close()
            if process.wait(timeout=30):
                raise Failure("Snapshot holder ended unexpectedly.")
        finally:
            if process.poll() is None:
                process.kill()
                process.wait()

def ident(s):
    return '"' + s.replace('"','""') + '"'

def inventory(client, snapshot=None):
    meta = json.loads(client.sql((HERE/"metadata.sql").read_text(encoding="utf-8"), snapshot))
    rows = json.loads(client.sql("""SELECT coalesce(json_agg(json_build_object('schema',n.nspname,'table',c.relname)), '[]')
 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
 WHERE c.relkind='r' AND n.nspname NOT IN ('pg_catalog','information_schema')
 AND n.nspname NOT LIKE 'pg_toast%' AND n.nspname NOT LIKE 'pg_temp%'""", snapshot))
    counts = []
    for row in rows:
        table = ident(row["schema"])+"."+ident(row["table"])
        count = int(client.sql("SELECT count(*) FROM "+table, snapshot))
        # Row multiset fingerprint includes duplicates and NULLs, independent of physical row order.
        digest = client.sql("SELECT md5(coalesce(string_agg(h,',' ORDER BY h),'')) FROM "
                            "(SELECT md5(row_to_json(t)::text) h FROM "+table+" t) hashes", snapshot)
        counts.append({**row,"count":count,"row_multiset_md5":digest})
    meta["tables"] = sorted(counts, key=lambda x:(x["schema"],x["table"]))
    semantic={}
    names={(r["schema"],r["table"]) for r in rows}
    if ("public","nama_demo_snapshot") in names:
        semantic["demo_snapshot"]=json.loads(client.sql("""
 SELECT coalesce(json_agg(json_build_object(
 'row_id',id,'persons',jsonb_array_length(data->'persons'),'positions',jsonb_array_length(data->'positions'),
 'kpis',jsonb_array_length(data->'kpis'),'process_nodes',jsonb_array_length(data->'nodes'),
 'profiles',jsonb_array_length(data->'profiles'),'documents',jsonb_array_length(data->'documents'))),'[]')
 FROM public.nama_demo_snapshot""",snapshot))
    if ("public","nama_demo_okr") in names:
        semantic["demo_okr"]=json.loads(client.sql("""
 SELECT coalesce(json_agg(json_build_object('objectives',jsonb_array_length(portfolio->'objectives'),
 'key_results',jsonb_array_length(portfolio->'keyResults'),'cycles',jsonb_array_length(portfolio->'cycles'))),'[]')
 FROM public.nama_demo_okr""",snapshot))
    meta["semantic_counts"]=semantic
    return meta

def sha256(path):
    digest=hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda:stream.read(1024*1024),b""):
            digest.update(chunk)
    return digest.hexdigest()

def checksums(root):
    result = {}
    for p in sorted(root.rglob("*")):
        if p.is_file() and p.name != "SHA256SUMS.json":
            result[p.relative_to(root).as_posix()] = sha256(p)
    write_json(root/"SHA256SUMS.json",result)

def verify(root):
    root = root.resolve()
    sums = json.loads((root/"SHA256SUMS.json").read_text(encoding="utf-8"))
    actual = {p.relative_to(root).as_posix() for p in root.rglob("*") if p.is_file() and p.name!="SHA256SUMS.json"}
    if actual != set(sums):
        raise Failure("Backup file set changed.")
    for name,digest in sums.items():
        p = root/name
        if p.is_symlink() or root not in p.resolve().parents or sha256(p)!=digest:
            raise Failure("Backup checksum mismatch.")
    if any(p.is_symlink() for p in root.rglob("*")):
        raise Failure("Symbolic links are not allowed in a backup.")
    manifest = json.loads((root/"manifest.json").read_text(encoding="utf-8"))
    if not manifest.get("database_complete"):
        raise Failure("Original database/roles backup is incomplete.")
    return manifest

def backup_role_name(project, name):
    return bool(re.fullmatch(r"nama_backup_" + project + r"_[0-9a-f]{12}", name))

def validate_endpoint(project, transport, host, port, user, verified=False, temporary=False):
    ref = PROJECTS[project]
    role = user if transport == "direct" else user.removesuffix("." + ref)
    if temporary:
        if not backup_role_name(project, role):
            raise Failure("Unrecognized temporary backup role for the selected project.")
    elif role != "postgres":
        raise Failure("Use postgres or an explicit temporary backup role.")
    if transport=="direct":
        if host != "db."+ref+".supabase.co" or port!=5432 or user!=role:
            raise Failure("Direct endpoint must match the selected project's official PostgreSQL endpoint.")
    elif transport=="session":
        if not verified or not host.endswith(".pooler.supabase.com") or port!=5432 or user!=role+"."+ref:
            raise Failure("Use the exact Session Pooler host from Connect, port 5432, project-qualified user and explicit verification.")
    else:
        raise Failure("Only direct or verified Session Pooler is supported.")

def capture(client, root, project, transport, attachments=None, temporary_role=None):
    """Library entry point also used against isolated synthetic fixtures."""
    private_dir(root)
    manifest = {"format":1,"project":project,"project_ref":PROJECTS.get(project),"started_at":stamp(),
                "database_complete":False,"environment_complete":False,"transport":transport,
                "source_read_only":True,"roles_global_snapshot":"observed separately; maintenance window recommended"}
    write_json(root/"manifest.json",manifest)
    try:
        manifest["phase"]="client"
        manifest["client"] = client.version()
        source=json.loads(client.sql("SELECT json_build_object('database',current_database(),'user',current_user,'server_version',current_setting('server_version'),'server_version_num',current_setting('server_version_num'))"))
        if int(source["server_version_num"])>=180000:
            raise Failure("Source server is newer than PG17. Use a matching approved backup client.")
        manifest["server"] = source
        if temporary_role:
            if source["user"] != temporary_role:
                raise Failure("Connected identity differs from expected temporary role.")
            role = json.loads(client.sql("""SELECT json_build_object(
                'read_all',pg_has_role(current_user,'pg_read_all_data','USAGE'),
                'bypass',rolbypassrls,'superuser',rolsuper,'create_role',rolcreaterole,
                'create_db',rolcreatedb,'replication',rolreplication,
                'expires',rolvaliduntil > now() AND rolvaliduntil <= now()+interval '60 minutes',
                'read_only',current_setting('default_transaction_read_only')='on')
                FROM pg_roles WHERE rolname=current_user"""))
            if not (role["read_all"] and role["bypass"] and role["expires"] and role["read_only"]
                    and not any(role[k] for k in ("superuser","create_role","create_db","replication"))):
                raise Failure("Temporary role privileges or expiry do not match backup policy.")
            manifest["temporary_role"] = temporary_role
            manifest["role_password_hashes_included"] = False
        else:
            manifest["role_password_hashes_included"] = True
        manifest["data_snapshot"]="one exported repeatable-read snapshot shared by pg_dump and row reconciliation"
        manifest["phase"]="archive-and-inventory"
        with client.snapshot() as snap:
            with (root/"database.dump").open("xb") as out:
                client.run("pg_dump",["--format=custom","--compress=6","--no-password","--snapshot="+snap],output=out)
            meta=inventory(client,snap)
            write_json(root/"inventory.json",meta)
            # pg_dump does not preserve arbitrary extension-owned relation contents.
            extension_tables={(t["schema"],t["table"]) for t in meta.get("extension_tables",[])}
            if any(t["count"] and (t["schema"],t["table"]) in extension_tables for t in meta["tables"]):
                raise Failure("Nonempty extension-owned tables require a reviewed extension-specific export. Original capture is incomplete.")
        manifest["phase"]="global-roles"
        with (root/"roles.sql").open("xb") as out:
            client.run("pg_dumpall",["--roles-only","--no-password"] + (["--no-role-passwords"] if temporary_role else []),output=out)
        manifest["phase"]="schema-and-toc"
        with (root/"schema.sql").open("xb") as out:
            client.run("pg_restore",["--schema-only","--file=-"],data=root/"database.dump",output=out)
        toc=client.run("pg_restore",["--list"],data=root/"database.dump")
        (root/"archive.toc").write_bytes(toc)
        if attachments:
            shutil.copytree(attachments,root/"operator-attachments",symlinks=False)
        manifest["phase"]="database-captured"
        manifest["database_complete"]=True
        manifest["completed_at"]=stamp()
        manifest["storage_objects"]=sum(t["count"] for t in meta["tables"] if t["schema"]=="storage" and t["table"]=="objects")
        manifest["vault_rows"]=sum(t["count"] for t in meta["tables"] if t["schema"]=="vault" and t["table"]=="secrets")
        manifest["environment_complete"]=False
        manifest["remaining"]=["Verify Auth/Edge configuration, external encryption keys, external links and browser-only data using the operator checklist.",
                               "Storage binaries are NOT included if storage_objects > 0.",
                               "Roles and Auth records are sensitive recovery material. This toolkit never executes roles.sql."]
        if temporary_role:
            manifest["remaining"].append("Database login role passwords were deliberately omitted; recreate service credentials separately. Auth table data remains in database.dump.")
    finally:
        write_json(root/"manifest.json",manifest)
        checksums(root)
    return manifest

# On 2026-12-19, read-only catalog joins verified these two physical objects
# belong exclusively to vault.secrets on BOTH hosted project refs.
# Historical inventories included them because pg_describe_object's schema
# filter did not recognize internal pg_toast objects. This is intentionally
# not a general rule for arbitrary pg_toast objects or other projects.
REVIEWED_VAULT_TOAST = frozenset({
    "toast table pg_toast.pg_toast_16608",
    "index pg_toast.pg_toast_16608_index",
})

def vault_dependency_blockers(manifest, meta):
    dependents = set(meta["vault_external_dependents"])
    known_project = (manifest.get("project") in PROJECTS and
                     manifest.get("project_ref") == PROJECTS[manifest["project"]])
    vault_empty = any(t["schema"]=="vault" and t["table"]=="secrets" and t["count"]==0 for t in meta["tables"])
    registered = any(t["schema"]=="vault" and t["table"]=="secrets" and t["extension"]=="supabase_vault"
                     for t in meta.get("extension_tables", []))
    if known_project and vault_empty and registered and dependents == REVIEWED_VAULT_TOAST:
        return set()
    return dependents

def compatible_toc(root, skip_vault):
    manifest=verify(root)
    meta=json.loads((root/"inventory.json").read_text(encoding="utf-8"))
    lines=(root/"archive.toc").read_text(encoding="utf-8").splitlines()
    if not skip_vault:
        return "\n".join(lines)+"\n", []
    if vault_dependency_blockers(manifest, meta) or meta["vault_text_references"]:
        raise Failure("Vault dependency evidence blocks removal. Preserve the original and resolve dependencies explicitly.")
    if any(t["schema"]=="vault" and t["count"] for t in meta["tables"]):
        raise Failure("Vault is not empty. Refusing compatibility omission.")
    removed=[]
    for i,line in enumerate(lines):
        if line.startswith(";"):
            continue
        extension_entry=re.search(r" (?:EXTENSION - supabase_vault|COMMENT - EXTENSION supabase_vault|SCHEMA - vault|ACL - SCHEMA vault|COMMENT - SCHEMA vault)(?: |$)",line)
        vault_entry=re.search(r" (?:TABLE DATA|TABLE|SEQUENCE SET|SEQUENCE OWNED BY|SEQUENCE|FUNCTION|PROCEDURE|VIEW|MATERIALIZED VIEW DATA|MATERIALIZED VIEW|INDEX|CONSTRAINT|FK CONSTRAINT|TRIGGER|POLICY|ROW SECURITY|ACL|COMMENT|DEFAULT ACL) vault ",line)
        if extension_entry or vault_entry:
            removed.append(line)
            lines[i]="; compatibility omission: "+line
    return "\n".join(lines)+"\n",removed

def docker(*args, data=None, output=None, private_error=None):
    return checked_process(["docker"]+list(args),data=data,output=output,private_error=private_error)

class LabClient:
    """Only a container created and labeled by this toolkit. No network target parameter."""
    def __init__(self, container):
        label=docker("inspect","--format",'{{ index .Config.Labels "org.nama.migration-lab" }}',container).decode().strip()
        ports=docker("inspect","--format","{{json .HostConfig.PortBindings}}",container).decode().strip()
        network=docker("inspect","--format","{{.HostConfig.NetworkMode}}",container).decode().strip()
        if label!="true" or ports not in ("null","{}") or network!="none":
            raise Failure("Not an isolated, unexposed migration rehearsal container.")
        self.container=container
    def run(self,tool,args,data=None,output=None,private_error=None):
        return docker("exec","-i","-u","postgres",self.container,tool,*args,data=data,output=output,private_error=private_error)
    def sql(self,sql,snapshot=None):
        result=self.run("psql",["-X","-qAt","-v","ON_ERROR_STOP=1","-d","postgres"],data=sql.encode())
        return result.decode().strip()

def reconcile(before,after, omitted=()):
    bm={(t["schema"],t["table"]):t for t in before["tables"] if t["schema"] not in omitted}
    am={(t["schema"],t["table"]):t for t in after["tables"] if t["schema"] not in omitted}
    differences=[]
    for key in sorted(bm.keys()|am.keys()):
        b,a=bm.get(key),am.get(key)
        if not b or not a or (b["count"],b["row_multiset_md5"])!=(a["count"],a["row_multiset_md5"]):
            differences.append({"schema":key[0],"table":key[1],"before":b,"after":a})
    # Restoring with --no-owner/--no-acl does not verify grants. Policies and RLS still must match.
    bsec={(x["schema"],x["table"]):(x["rls"],x["force_rls"]) for x in before["table_security"] if x["schema"] not in omitted}
    asec={(x["schema"],x["table"]):(x["rls"],x["force_rls"]) for x in after["table_security"] if x["schema"] not in omitted}
    return {"data_match":not differences,"differences":differences,"rls_flags_match":bsec==asec,
            "policies_match":sorted(json.dumps(p,sort_keys=True) for p in before["policies"])==sorted(json.dumps(p,sort_keys=True) for p in after["policies"]),
            "grants_and_owners_replayed":False}

def create_policy_role_stubs(lab, meta):
    # Policies refer to role names even with pg_restore --no-privileges.
    # No source roles.sql, grants, membership, password, login or bypass is replayed.
    expected = {role for policy in meta["policies"] for role in policy["roles"]} - {"public", "PUBLIC"}
    existing = set(json.loads(lab.sql("SELECT coalesce(json_agg(rolname),'[]') FROM pg_roles")))
    missing = sorted(expected-existing)
    for role in missing:
        if role.startswith("pg_") or not role or "\x00" in role:
            raise Failure("Unrecognized policy role for isolated restore.")
        lab.sql("CREATE ROLE "+ident(role)+" NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS")
    return missing

def rehearse(root, output, skip_vault=False):
    manifest=verify(root)
    private_dir(output)
    toc,removed=compatible_toc(root,skip_vault)
    (output/"restore.toc").write_text(toc,encoding="utf-8")
    container="nama-migration-lab-"+uuid.uuid4().hex[:12]
    report={"started_at":stamp(),"source_project":manifest["project"],"container":container,
            "complete":False,"original_database_sha256":sha256(root/"database.dump"),"removed_toc_entries":removed,"scope":"disposable local PostgreSQL only",
            "security_limit":"Original ownership, global roles and ACLs are preserved but not executed."}
    write_json(output/"rehearsal.json",report)
    try:
        docker("run","--pull=never","--detach","--name",container,"--network","none","--label","org.nama.migration-lab=true",
               "--env","POSTGRES_HOST_AUTH_METHOD=trust",IMAGE)
        import time
        for _ in range(60):
            try:
                if docker("exec",container,"cat","/proc/1/comm").strip()!=b"postgres":
                    raise Failure("PostgreSQL initialization is still running.")
                lab=LabClient(container)
                lab.sql("select 1")
                break
            except Failure:
                time.sleep(1)
        else:
            raise Failure("Local PostgreSQL did not become ready.")
        before=json.loads((root/"inventory.json").read_text(encoding="utf-8"))
        report["policy_role_stubs"]=create_policy_role_stubs(lab,before)
        report["phase"]="restore"
        write_json(output/"rehearsal.json",report)
        # No privileged role replay. Missing extension/role requirements produce a real failure.
        for filename in ("database.dump",):
            docker("cp",str(root/filename),container+":/tmp/"+filename)
        docker("cp",str(output/"restore.toc"),container+":/tmp/restore.toc")
        docker("exec",container,"chown","postgres:postgres","/tmp/database.dump","/tmp/restore.toc")
        lab.run("pg_restore",["--single-transaction","--exit-on-error","--no-owner","--no-privileges",
                             "--no-tablespaces","--use-list=/tmp/restore.toc","--dbname=postgres","/tmp/database.dump"],
                private_error=output/"restore-stderr.private.txt")
        report["phase"]="reconcile"
        after=inventory(lab)
        write_json(output/"restored-inventory.json",after)
        before=json.loads((root/"inventory.json").read_text(encoding="utf-8"))
        result=reconcile(before,after,("vault",) if skip_vault else ())
        write_json(output/"reconciliation.json",result)
        if not all(result[k] for k in ("data_match","rls_flags_match","policies_match")):
            raise Failure("Restored data or policies differ. See the private reconciliation report.")
        report["complete"]=True
        report["phase"]="complete"
        report["validated"]="data, row fingerprints, policy definitions and RLS flags; not hosted Auth runtime or original ACL replay"
    finally:
        report["finished_at"]=stamp()
        write_json(output/"rehearsal.json",report)
        checksums(output)
    return report

def classify_rassan_scope(schema_rows, plan):
    """Fail closed on every unreviewed tenant column, including other schemas."""
    allowed={("public", table) for table in plan["organization_tables"]}
    deferred={tuple(name.split(".", 1)): reason
              for name, reason in plan.get("deferred_scoped_tables", {}).items()}
    if allowed.intersection(deferred):
        raise Failure("Overlapping staging and deferred scope plan.")
    present=set()
    held={}
    unknown=[]
    for row in schema_rows:
        key=(row["schema"],row["table"])
        if row["column"]!="organization_id":
            unknown.append(".".join((*key,row["column"])))
        elif key in allowed:
            present.add(key[1])
        elif key in deferred:
            held[key]=deferred[key]
        else:
            unknown.append(".".join((*key,row["column"])))
    if unknown:
        raise Failure("Unmapped tenant columns: "+", ".join(sorted(set(unknown)))+
                      ". No derived artifact is accepted.")
    return present,held

def derive(root, rehearsal, output):
    """Prune only a verified local clone, never the source or original backup."""
    verify(root)
    report=json.loads((rehearsal/"rehearsal.json").read_text(encoding="utf-8"))
    if not report.get("complete") or report["source_project"]!="rassan":
        raise Failure("A successful Rassan local rehearsal is required.")
    # Verify the original snapshot used in the rehearsal, not just its project label.
    original_hash=sha256(root/"database.dump")
    reference=json.loads((rehearsal/"reconciliation.json").read_text())
    if report.get("original_database_sha256")!=original_hash:
        raise Failure("Rehearsal belongs to a different original archive.")
    if not reference["data_match"]:
        raise Failure("Unreconciled rehearsal.")
    lab=LabClient(report["container"])
    restored=inventory(lab)
    expected=json.loads((rehearsal/"restored-inventory.json").read_text(encoding="utf-8"))
    if not reconcile(expected,restored)["data_match"]:
        raise Failure("The rehearsal database changed since verification.")
    private_dir(output)
    # This operation is deliberately limited to a separately-reviewed schema plan.
    plan=json.loads((HERE/"rassan-scope-plan.json").read_text(encoding="utf-8"))
    schema_rows=json.loads(lab.sql("""select coalesce(json_agg(json_build_object('schema',table_schema,'table',table_name,'column',column_name)),'[]')
 from information_schema.columns where column_name in ('organization_id','org_id')
 and table_schema not in ('pg_catalog','information_schema')"""))
    present,held=classify_rassan_scope(schema_rows,plan)
    # A target-only export is safer than mutating foreign-key graphs or cascading deletes.
    if "organizations" not in set(t["table"] for t in inventory(lab)["tables"] if t["schema"]=="public"):
        raise Failure("Expected normalized Rassan organizations schema is missing.")
    orgs=json.loads(lab.sql("select coalesce(json_agg(id::text),'[]') from public.organizations"))
    if REAL_ORG not in orgs or any(o not in (REAL_ORG,EXCLUDED_ORG) for o in orgs):
        raise Failure("Unexpected organization scope. No automatic exclusion is safe.")
    deferred_rows=[]
    for (schema,table),reason in sorted(held.items()):
        count=int(lab.sql("select count(*) from "+ident(schema)+"."+ident(table)+
                          " where organization_id='"+REAL_ORG+"'::uuid"))
        deferred_rows.append({"schema":schema,"table":table,"selected_org_count":count,
                              "reason":reason,"preserved_in_original":True})
    rows=[]
    for table in sorted(present|{"organizations"}):
        column="id" if table=="organizations" else "organization_id"
        payload=lab.sql("select coalesce(json_agg(t),'[]') from public."+ident(table)+" t where "+ident(column)+"='"+REAL_ORG+"'::uuid")
        values=json.loads(payload)
        if EXCLUDED_ORG in json.dumps(values):
            raise Failure("A selected record embeds the excluded organization. Manual mapping is required.")
        write_json(output/(table+".json"),values)
        rows.append({"table":table,"count":len(values)})
    # Do not silently include unscoped tables or Auth identities in a tenant data package.
    # Those stay in the original recovery archive and require a commercial identity mapping.
    write_json(output/"migration-manifest.json",{
        "format":1,"organization_id":REAL_ORG,"excluded_organization_id":EXCLUDED_ORG,
        "original_database_sha256":original_hash,"tables":rows,"deferred_scoped_tables":deferred_rows,"complete":False,
        "purpose":"tenant application-data staging, NOT a production-ready commercial database",
        "remaining":["Map unscoped/indirect tables, JSON snapshots, deferred account authorization and Auth UUID/identities against the commercial integration.",
                     "Review historical import lineage (including indirect runs) separately if needed; do not migrate old sessions.",
                     "Load through a reviewed target-schema mapping. No bulk production restore is provided."]})
    checksums(output)

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    sub=parser.add_subparsers(dest="action",required=True)
    b=sub.add_parser("backup")
    b.add_argument("--project",choices=PROJECTS,required=True)
    b.add_argument("--transport",choices=("direct","session"),required=True)
    b.add_argument("--host",required=True)
    b.add_argument("--port",type=int,default=5432)
    b.add_argument("--user",required=True)
    b.add_argument("--database",default="postgres")
    b.add_argument("--verified-session-pooler",action="store_true")
    b.add_argument("--temporary-role",action="store_true",help="Explicit short-lived backup role; database role passwords omitted, Auth table data retained.")
    b.add_argument("--engine",choices=("docker","native"),default="docker")
    b.add_argument("--ca-file")
    b.add_argument("--output",type=Path,required=True)
    b.add_argument("--attachments",type=Path)
    v=sub.add_parser("verify");v.add_argument("--backup",type=Path,required=True)
    r=sub.add_parser("rehearse");r.add_argument("--backup",type=Path,required=True);r.add_argument("--output",type=Path,required=True)
    r.add_argument("--omit-unused-vault",action="store_true")
    c=sub.add_parser("cleanup");c.add_argument("--rehearsal",type=Path,required=True)
    d=sub.add_parser("derive-rassan")
    d.add_argument("--backup",type=Path,required=True);d.add_argument("--rehearsal",type=Path,required=True);d.add_argument("--output",type=Path,required=True)
    args=parser.parse_args()
    try:
        if args.action=="backup":
            if in_worktree(args.output.resolve()):
                raise Failure("Keep private backup output outside every Git worktree.")
            validate_endpoint(args.project,args.transport,args.host,args.port,args.user,args.verified_session_pooler,args.temporary_role)
            if not sys.stdin.isatty():
                raise Failure("An interactive console is required. Do not pipe passwords or use an ISE/output transcript.")
            password=getpass.getpass("Database password (not saved in backup): ")
            if not password:
                raise Failure("Empty password is not permitted for a hosted backup.")
            with credentials(args.host,args.port,args.user,args.database,password) as secret:
                client=Client(host=args.host,port=args.port,user=args.user,database=args.database,secret=secret,
                              engine=args.engine,ca=args.ca_file)
                del password
                result=capture(client,args.output.resolve(),args.project,args.transport,args.attachments,temporary_role=(args.user.split(".")[0] if args.temporary_role else None))
                print("Database archive and roles captured. Environment completeness still requires the operator checklist.")
        elif args.action=="verify":
            verify(args.backup);print("File set and SHA-256 checksums verified.")
        elif args.action=="rehearse":
            result=rehearse(args.backup.resolve(),args.output.resolve(),args.omit_unused_vault)
            print("Local database reconciliation passed. Original roles/ACLs and hosted Auth runtime are not claimed verified.")
            print("Private local container: "+result["container"]+" (remove it after review).")
        elif args.action=="cleanup":
            report=json.loads((args.rehearsal/"rehearsal.json").read_text(encoding="utf-8"))
            name=report["container"]
            if not re.fullmatch(r"nama-migration-lab-[a-f0-9]{12}",name):
                raise Failure("Unexpected rehearsal container name.")
            LabClient(name)
            docker("rm","-f","-v",name)
            print("Only the named local rehearsal container was removed. Original artifacts remain intact.")
        elif args.action=="derive-rassan":
            derive(args.backup.resolve(),args.rehearsal.resolve(),args.output.resolve())
            print("Tenant-only staging exported. Read migration-manifest.json before any integration.")
    except (Failure,OSError,ValueError,subprocess.SubprocessError) as error:
        # Never print arbitrary subprocess output, connection values, SQL or row contents.
        message=str(error) if isinstance(error,Failure) else "Operation failed. Inspect local prerequisites and private artifacts."
        print(message,file=sys.stderr)
        return 1
    return 0
if __name__=="__main__":
    sys.exit(main())

