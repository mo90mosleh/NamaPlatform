"""Synthetic local-only PG17 exercise. No hosted credentials, no role creation."""
import contextlib
import importlib.util
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import time
import uuid

SPEC=importlib.util.spec_from_file_location("toolkit",Path(__file__).parents[1]/"toolkit.py")
t=importlib.util.module_from_spec(SPEC);SPEC.loader.exec_module(t)
class Fixture(t.LabClient):
    def version(self):
        return self.run("pg_dump",["--version"]).decode().strip()
    def sql(self,sql,snapshot=None):
        prefix="BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;"
        if snapshot:prefix+="SET TRANSACTION SNAPSHOT '"+snapshot+"';"
        return super().sql(prefix+sql+";COMMIT;")
    @contextlib.contextmanager
    def snapshot(self):
        p=subprocess.Popen(["docker","exec","-i","-u","postgres",self.container,"psql","-X","-qAt","-v","ON_ERROR_STOP=1"],
                           stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL)
        try:
            p.stdin.write(b"begin isolation level repeatable read read only;select pg_export_snapshot();\n");p.stdin.flush()
            snap=p.stdout.readline().decode().strip()
            if not snap:raise AssertionError("snapshot missing")
            yield snap
            p.stdin.write(b"rollback;\n");p.stdin.close();assert p.wait(timeout=20)==0
        finally:
            if p.poll() is None:p.kill();p.wait()

def main():
    name="nama-migration-lab-fixture-"+uuid.uuid4().hex[:8]
    containers=[name]
    with tempfile.TemporaryDirectory(prefix="nama-toolkit-fixture-") as tmp:
        root=Path(tmp)
        try:
            t.docker("run","--detach","--name",name,"--network","none","--label","org.nama.migration-lab=true",
                     "--env","POSTGRES_HOST_AUTH_METHOD=trust",t.IMAGE)
            for _ in range(60):
                try:
                    if t.docker("exec",name,"cat","/proc/1/comm").strip()!=b"postgres":
                        raise t.Failure("initializing")
                    source=Fixture(name);source.sql("select 1");break
                except t.Failure:time.sleep(1)
            else:raise AssertionError("fixture did not start")
            fixture=subprocess.run(["docker","exec","-i","-u","postgres",name,"psql","-X","-q","-v","ON_ERROR_STOP=1"],
                                   input=(Path(__file__).parent/"fixture.sql").read_bytes(),capture_output=True)
            if fixture.returncode:
                raise AssertionError(fixture.stderr.decode())
            backup=root/"original"
            result=t.capture(source,backup,"rassan","isolated synthetic fixture")
            assert result["database_complete"] and not result["environment_complete"]
            assert t.verify(backup)["project"]=="rassan"
            original=t.sha256(backup/"database.dump")
            manifest=t.rehearse(backup,root/"restore")
            containers.append(manifest["container"])
            assert manifest["complete"]
            info=json.loads((backup/"inventory.json").read_text())
            assert info["semantic_counts"]["demo_snapshot"][0]["persons"]==0
            assert info["semantic_counts"]["demo_okr"][0]["objectives"]==0
            t.derive(backup,root/"restore",root/"migration")
            persons=json.loads((root/"migration/persons.json").read_text())
            assert len(persons)==1 and persons[0]["organization_id"]==t.REAL_ORG
            assert t.EXCLUDED_ORG not in (root/"migration/persons.json").read_text()
            measurements=json.loads((root/"migration/kpi_measurements.json").read_text())
            assert len(measurements)==1 and measurements[0]["actual_value"]==0 and measurements[0]["revision"]==2
            assert t.sha256(backup/"database.dump")==original
            assert source.sql("select count(*) from public.persons")=="2"
            restored=t.LabClient(manifest["container"])
            assert restored.sql("select encrypted_password from auth.users")=="synthetic-hash-not-a-real-password"
            assert restored.sql("select count(*) from auth.identities")=="1"
            # Changed local data must invalidate derivation; the source is untouched.
            restored.sql("update public.persons set name='changed' where organization_id='"+t.REAL_ORG+"'")
            try:t.derive(backup,root/"restore",root/"invalid")
            except t.Failure:pass
            else:raise AssertionError("changed rehearsal accepted")
            print("PASS PG17 original backup, restore, Auth UUID/hash/identity, policies, reconciliation, tenant exclusion, immutable original, tamper rejection")
        finally:
            report=root/"restore"/"rehearsal.json"
            if report.exists():
                containers.append(json.loads(report.read_text())["container"])
            for container in set(containers):
                subprocess.run(["docker","rm","-f",container],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
if __name__=="__main__":main()
