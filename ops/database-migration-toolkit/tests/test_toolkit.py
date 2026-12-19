import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

SPEC=importlib.util.spec_from_file_location("toolkit",Path(__file__).parents[1]/"toolkit.py")
t=importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(t)
class Tests(unittest.TestCase):
    def test_endpoint_is_pinned_to_project(self):
        for name,ref in t.PROJECTS.items():
            t.validate_endpoint(name,"direct","db."+ref+".supabase.co",5432,"postgres")
            t.validate_endpoint(name,"session","aws-0-region.pooler.supabase.com",5432,"postgres."+ref,True)
        for args in [("demo","session","x.pooler.supabase.com",6543,"postgres."+t.PROJECTS["demo"],True),
                     ("demo","direct","db."+t.PROJECTS["rassan"]+".supabase.co",5432,"postgres",False),
                     ("demo","session","x.pooler.supabase.com",5432,"postgres."+t.PROJECTS["demo"],False)]:
            with self.assertRaises(t.Failure):t.validate_endpoint(*args)
    def test_password_escape_cleanup_and_no_password_arguments(self):
        with t.credentials("host",5432,"postgres","postgres","secret:back\\slash") as secret:
            self.assertEqual((secret/"pgpass").read_text(),"host:5432:postgres:postgres:secret\\:back\\\\slash\n")
            c=t.Client(host="host",port=5432,user="postgres",database="postgres",secret=secret)
            command=c.command("pg_dump",["--version"])
            self.assertNotIn("secret:back",json.dumps(command))
            self.assertNotIn("PGPASSWORD",c.env)
        self.assertFalse(secret.exists())
        with self.assertRaises(t.Failure):t.pgpass("x\ny")
    def test_checksums_detect_tampering_and_missing_files(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);t.write_json(root/"manifest.json",{"database_complete":True})
            (root/"database.dump").write_bytes(b"fixture")
            t.checksums(root);t.verify(root)
            (root/"database.dump").write_bytes(b"changed")
            with self.assertRaises(t.Failure):t.verify(root)
    def test_vault_omission_is_surgical_and_fails_closed(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);t.write_json(root/"manifest.json",{"database_complete":True})
            meta={"vault_external_dependents":[],"vault_text_references":[],"tables":[]}
            t.write_json(root/"inventory.json",meta)
            toc="1; 3079 20 EXTENSION - supabase_vault\n2; 0 0 COMMENT - EXTENSION supabase_vault\n3; 0 0 TABLE DATA public persons postgres\n4; 0 0 TABLE DATA vault secrets postgres\n"
            (root/"archive.toc").write_text(toc);t.checksums(root)
            derived,removed=t.compatible_toc(root,True)
            self.assertEqual(len(removed),3)
            self.assertIn("3; 0 0 TABLE DATA public persons postgres",derived)
            self.assertEqual((root/"archive.toc").read_text(),toc)
            meta["vault_text_references"]=[{"name":"uses_vault"}]
            t.write_json(root/"inventory.json",meta);t.checksums(root)
            with self.assertRaises(t.Failure):t.compatible_toc(root,True)
    def test_rehearsal_rejects_exposed_or_networked_containers(self):
        for responses in [(b"true",b'{"5432/tcp":[]}',b"none"),(b"true",b"{}",b"bridge"),(b"false",b"{}",b"none")]:
            with patch.object(t,"docker",side_effect=responses), self.assertRaises(t.Failure):
                t.LabClient("synthetic")
    def test_database_errors_do_not_echo_sensitive_stderr(self):
        import subprocess
        result=subprocess.CompletedProcess([],1,b"",b"password authentication failed: synthetic-private-value")
        with patch.object(t.subprocess,"run",return_value=result):
            with self.assertRaises(t.Failure) as error:t.checked_process(["fixture"])
            self.assertNotIn("synthetic-private-value",str(error.exception))
    def test_reconciliation_compares_values_not_just_counts(self):
        base={"tables":[{"schema":"public","table":"persons","count":1,"row_multiset_md5":"a"}],
              "policies":[],"table_security":[]}
        other=json.loads(json.dumps(base));other["tables"][0]["row_multiset_md5"]="b"
        self.assertFalse(t.reconcile(base,other)["data_match"])
if __name__=="__main__":unittest.main()
