import importlib.util
import json
from pathlib import Path
import unittest

SPEC=importlib.util.spec_from_file_location("toolkit",Path(__file__).parents[1]/"toolkit.py")
t=importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(t)
PLAN=json.loads((Path(__file__).parents[1]/"rassan-scope-plan.json").read_text())

def row(schema,table,column="organization_id"):
    return {"schema":schema,"table":table,"column":column}

class Scope(unittest.TestCase):
    def test_reviewed_rassan_catalog(self):
        tables="assignments authority_rows bpms_references documents kpi_data_requirements kpi_measurements kpi_org_links kpis org_units persons portal_memberships positions process_kpis process_models process_nodes process_permissions process_profiles process_relations process_training_videos raci_rows sessions users".split()
        rows=[row("public",name) for name in tables]+[row("portal_auth","owner_emails")]+[row("rassan_import",name) for name in ("batches","changes","registry")]
        present,held=t.classify_rassan_scope(rows,PLAN)
        self.assertEqual(present,set(tables)-{"users","sessions"})
        self.assertEqual(set(held),{("public","users"),("public","sessions"),("portal_auth","owner_emails"),("rassan_import","batches"),("rassan_import","changes"),("rassan_import","registry")})
    def test_unknown_scope_rejects(self):
        for unknown in [row("new_schema","persons"),row("public","unknown"),row("public","persons","org_id"),row("rassan_import","unknown")]:
            with self.subTest(unknown=unknown),self.assertRaises(t.Failure):
                t.classify_rassan_scope([row("public","persons"),unknown],PLAN)
    def test_no_overlapping_scope(self):
        plan=dict(PLAN,organization_tables=PLAN["organization_tables"]+["users"])
        with self.assertRaises(t.Failure):
            t.classify_rassan_scope([],plan)

if __name__=="__main__":unittest.main()
