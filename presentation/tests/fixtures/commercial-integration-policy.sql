insert into auth.sessions(id,user_id) values
 ('c0000000-0000-4000-8000-000000000003','b0000000-0000-4000-8000-000000000003') on conflict do nothing;
insert into nama_commercial.deployment(deployment_id,organization_id)
values('commercial-integration-fixture','a0000000-0000-4000-8000-000000000001');
select nama_commercial.publish_policy('commercial-integration-fixture','a0000000-0000-4000-8000-000000000001',0,
  'configured','1','{"org_chart":true,"kpi":true,"assistant.namayar":true,"admin.namasaz":true,"admin.namasaz.org_chart":true,
    "admin.namasaz.kpi":true,"core.tours":true,"core.feedback":true,"kpi.power_bi":true,"integration.power_bi":true}');
