insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data) values
 ('00000000-0000-0000-0000-000000000001','admin@nama-demo.example',now(),'{"nama_demo_admin":true}'),
 ('00000000-0000-0000-0000-000000000002','person@example.invalid',now(),'{}'),
 ('00000000-0000-0000-0000-000000000003','viewer@nama-demo.example',now(),'{"nama_demo_viewer":true}');
insert into auth.sessions values
 ('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000001',null),
 ('10000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000002',null),
 ('10000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000003',null),
 ('10000000-0000-0000-0000-000000000004','00000000-0000-0000-0000-000000000001',null);
insert into public.persons values ('20000000-0000-0000-0000-000000000001'),('20000000-0000-0000-0000-000000000002');
insert into public.nama_demo_accounts(person_id,email,username,user_id,active) values
 ('20000000-0000-0000-0000-000000000001','person@example.invalid','person-one','00000000-0000-0000-0000-000000000002',true);
insert into public.positions values ('30000000-0000-0000-0000-000000000001','A',null);
insert into public.assignments select id,'30000000-0000-0000-0000-000000000001' from public.persons;
update public.nama_demo_snapshot set data=data || '{
 "kpis":[{"id":"k","name":"Real KPI","frequency":"ماهانه","preferred_direction":"HIGHER"}],
 "kpiOrgLinks":[{"kpi_id":"k","position_id":"30000000-0000-0000-0000-000000000001"}],
 "persons":[{"id":"20000000-0000-0000-0000-000000000001"},{"id":"20000000-0000-0000-0000-000000000002"}],
 "positions":[{"id":"30000000-0000-0000-0000-000000000001"}],
 "assignments":[
   {"position_id":"30000000-0000-0000-0000-000000000001","person_id":"20000000-0000-0000-0000-000000000001"},
   {"position_id":"30000000-0000-0000-0000-000000000001","person_id":"20000000-0000-0000-0000-000000000002"}],
 "nodes":[],"governance":{},"units":[]
}'::jsonb;
