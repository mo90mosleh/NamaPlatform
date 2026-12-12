-- Synthetic PostgreSQL seed for scripts/test-database.mjs. Its IDs match the
-- existing policy and assertions. This fixture is independent of demo imports.
INSERT INTO organizations (id, name)
VALUES ('a0000000-0000-4000-8000-000000000001', 'Legacy test organization');

INSERT INTO org_units (id, organization_id, name) VALUES
 ('b0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001', 'Sales'),
 ('b0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000001', 'Operations'),
 ('b0000000-0000-4000-8000-000000000003', 'a0000000-0000-4000-8000-000000000001', 'Planning'),
 ('b0000000-0000-4000-8000-000000000004', 'a0000000-0000-4000-8000-000000000001', 'Quality'),
 ('b0000000-0000-4000-8000-000000000005', 'a0000000-0000-4000-8000-000000000001', 'Warehouse'),
 ('b0000000-0000-4000-8000-000000000006', 'a0000000-0000-4000-8000-000000000001', 'Finance'),
 ('b0000000-0000-4000-8000-000000000007', 'a0000000-0000-4000-8000-000000000001', 'Customer service');

-- The unit cycle assertion tries to make Sales report to its own child.
UPDATE org_units SET parent_id = 'b0000000-0000-4000-8000-000000000001'
WHERE id = 'b0000000-0000-4000-8000-000000000005';

INSERT INTO process_nodes (id, organization_id, kind, code, name) VALUES
 ('c0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001', 'GROUP', 'G1', 'Operations group'),
 ('c0000000-0000-4000-8000-000000000011', 'a0000000-0000-4000-8000-000000000001', 'PROCESS', 'P1', 'Order completion');
