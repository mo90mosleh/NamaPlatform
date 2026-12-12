insert into public.organizations(id,name) values ('a0000000-0000-4000-8000-000000000001','Test organization');
insert into auth.users(id,email,email_confirmed_at) values
 ('b0000000-0000-4000-8000-000000000001','admin@example.test',now()),
 ('b0000000-0000-4000-8000-000000000002','viewer@example.test',now()),
 ('b0000000-0000-4000-8000-000000000003','outsider@example.test',now());
insert into auth.sessions(id,user_id) values
 ('c0000000-0000-4000-8000-000000000001','b0000000-0000-4000-8000-000000000001'),
 ('c0000000-0000-4000-8000-000000000002','b0000000-0000-4000-8000-000000000002'),
 ('c0000000-0000-4000-8000-000000000003','b0000000-0000-4000-8000-000000000003');
insert into public.kpis(id,organization_id,code,name,target_value) values
 ('d0000000-0000-4000-8000-000000000001','a0000000-0000-4000-8000-000000000001','P-1','Delivery',70);
