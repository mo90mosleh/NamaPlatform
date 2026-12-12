insert into public.portal_memberships(organization_id,user_id,role) values
 ('a0000000-0000-4000-8000-000000000001','b0000000-0000-4000-8000-000000000001','ADMIN'),
 ('a0000000-0000-4000-8000-000000000001','b0000000-0000-4000-8000-000000000002','VIEWER');
insert into public.org_units(id,organization_id,name)
 values('e0000000-0000-4000-8000-000000000001','a0000000-0000-4000-8000-000000000001','Operations');
insert into public.positions(id,organization_id,org_unit_id,title)
 values('e0000000-0000-4000-8000-000000000002','a0000000-0000-4000-8000-000000000001','e0000000-0000-4000-8000-000000000001','Manager');
insert into public.process_nodes(id,organization_id,kind,code,name,visibility) values
 ('f0000000-0000-4000-8000-000000000001','a0000000-0000-4000-8000-000000000001','PROCESS','P1','Enabled process','ORGANIZATION'),
 ('f0000000-0000-4000-8000-000000000002','a0000000-0000-4000-8000-000000000001','PROCESS','P2','Restricted process','RESTRICTED');
insert into public.process_kpis(organization_id,process_id,kpi_id)
 values('a0000000-0000-4000-8000-000000000001','f0000000-0000-4000-8000-000000000001','d0000000-0000-4000-8000-000000000001');

-- Minimal versions of legacy surfaces to verify the cutover removes their grants.
create table public.nama_demo_okr(id integer primary key,portfolio jsonb,initial_portfolio jsonb);
insert into public.nama_demo_okr values (1,
 '{
   "cycles":[{"id":"fixture-cycle","title":"Fixture cycle","status":"ACTIVE","startDate":"2026-03-01","endDate":"2026-06-30"}],
   "objectives":[{"id":"historical","code":"O1","title":"Historical objective","description":"","cycleId":"fixture-cycle","parentId":null,"level":"COMPANY","ownerUnitId":null,"pillar":"Operations","confidence":"ON_TRACK","processIds":["f0000000-0000-4000-8000-000000000001"]}],
   "keyResults":[{"id":"kr","objectiveId":"historical","title":"Historical result","baseline":60,"current":75,"target":90,"unit":"%","weight":1,"kpiId":"d0000000-0000-4000-8000-000000000001"}],
   "checkins":[{"id":"original","keyResultId":"kr","objectiveId":"historical","previous":60,"value":75,"confidence":"ON_TRACK","note":"Fixture","createdAt":"2026-04-15T12:00:00Z"}]
 }',
 '{"cycles":[],"objectives":[],"keyResults":[],"checkins":[]}');
create function public.nama_demo_authenticated_snapshot() returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object('nodes',jsonb_agg(to_jsonb(n))) from public.process_nodes n
$$;
create view public.legacy_process_view as select * from public.process_nodes;
grant select on public.legacy_process_view,public.nama_demo_okr to anon,authenticated;
grant execute on function public.nama_demo_authenticated_snapshot() to authenticated;
grant update(name) on public.organizations to authenticated;
