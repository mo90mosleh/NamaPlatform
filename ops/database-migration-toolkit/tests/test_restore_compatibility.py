from pathlib import Path
import importlib.util
import unittest
from unittest.mock import Mock
import copy
SPEC=importlib.util.spec_from_file_location("toolkit",Path(__file__).parents[1]/"toolkit.py")
t=importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(t)
class CompatibilityTests(unittest.TestCase):
    def setUp(self):
        self.manifest={"project":"demo","project_ref":t.PROJECTS["demo"]}
        self.meta={"vault_external_dependents":sorted(t.REVIEWED_VAULT_TOAST),
                   "tables":[{"schema":"vault","table":"secrets","count":0}],
                   "extension_tables":[{"schema":"vault","table":"secrets","extension":"supabase_vault"}]}
    def test_only_catalog_verified_toast_pair(self):
        self.assertFalse(t.vault_dependency_blockers(self.manifest,self.meta))
        for change in ({"project_ref":"other"},{"project":"fixture"}):
            self.assertTrue(t.vault_dependency_blockers({**self.manifest,**change},self.meta))
        for extra in ("table public.real_dependency","toast table pg_toast.pg_toast_1234"):
            m=copy.deepcopy(self.meta)
            m["vault_external_dependents"].append(extra)
            self.assertTrue(t.vault_dependency_blockers(self.manifest,m))
        m=copy.deepcopy(self.meta);m["tables"][0]["count"]=1
        self.assertTrue(t.vault_dependency_blockers(self.manifest,m))
        m=copy.deepcopy(self.meta);m["extension_tables"]=[]
        self.assertTrue(t.vault_dependency_blockers(self.manifest,m))
    def test_stub_policy_roles_only(self):
        lab=Mock()
        lab.sql.side_effect=['["postgres","authenticated"]','']
        created=t.create_policy_role_stubs(lab,{"policies":[{"roles":["anon","authenticated","public"]}]})
        self.assertEqual(created,["anon"])
        sql=lab.sql.call_args_list[-1].args[0]
        self.assertEqual(sql,'CREATE ROLE "anon" NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS')
if __name__=="__main__":unittest.main()
