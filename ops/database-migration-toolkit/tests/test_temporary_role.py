import importlib.util
import datetime as dt
from pathlib import Path
import unittest
from unittest.mock import patch
ROOT=Path(__file__).parents[1]
def load(name,path):
    spec=importlib.util.spec_from_file_location(name,ROOT/path)
    module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
    return module
t=load("toolkit","toolkit.py")
r=load("prepare_role","prepare-role.py")
class TemporaryTests(unittest.TestCase):
    def test_scoped_login(self):
        for project,ref in t.PROJECTS.items():
            role=f"nama_backup_{project}_abcdef012345"
            t.validate_endpoint(project,"direct",f"db.{ref}.supabase.co",5432,role,temporary=True)
            t.validate_endpoint(project,"session","aws-0-region.pooler.supabase.com",5432,role+"."+ref,True,True)
            for user in ("postgres."+ref,role+".wrong",role.replace(project,"other")+"."+ref):
                with self.assertRaises(t.Failure):
                    t.validate_endpoint(project,"session","aws-0-region.pooler.supabase.com",5432,user,True,True)
            with self.assertRaises(t.Failure):
                t.validate_endpoint(project,"session","aws-0-region.pooler.supabase.com",5432,role+"."+ref,True)
    def test_proposal_never_prints_original_credential(self):
        secret="synthetic-"+("Z"*30)
        role,setup,cleanup=r.prepare("demo",secret,b"0123456789abcdef",dt.datetime(2026,1,1,tzinfo=dt.timezone.utc),"abcdef012345")
        self.assertNotIn(secret,setup+cleanup)
        self.assertIn("SCRAM-SHA-256$4096:",setup)
        self.assertIn("2026-01-01T00:45:00+00:00",setup)
        for keyword in ("NOSUPERUSER","NOCREATEDB","NOCREATEROLE","NOREPLICATION","BYPASSRLS","pg_read_all_data","default_transaction_read_only"):
            self.assertIn(keyword,setup)
        for keyword in ("NOLOGIN","NOBYPASSRLS","PASSWORD NULL","REVOKE","pg_terminate_backend","DROP ROLE"):
            self.assertIn(keyword,cleanup)
        self.assertIn(role,cleanup)
    def test_cached_image_only(self):
        c=t.Client(host="host",port=5432,user="postgres",database="postgres",secret=ROOT)
        self.assertIn("--pull=never",c.command("pg_dump",["--version"]))
if __name__=="__main__":unittest.main()
