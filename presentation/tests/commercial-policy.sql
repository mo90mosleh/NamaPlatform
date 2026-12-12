insert into nama_commercial.deployment(deployment_id,organization_id)
values('commercial-fixture','a0000000-0000-4000-8000-000000000001');
do $$
declare
  org constant uuid := 'a0000000-0000-4000-8000-000000000001';
begin
  if nama_commercial.available(org,'kpi') then raise exception 'Missing config granted KPI'; end if;
  perform nama_commercial.publish_policy('commercial-fixture',org,0,'configured','test','{"kpi":true}');
  if not nama_commercial.available(org,'kpi') or nama_commercial.available(org,'okr') then raise exception 'Bad projection'; end if;
  begin
    perform nama_commercial.publish_policy('another-deployment',org,1,'legacy',null,'{"okr":true}');
    raise exception 'Wrong deployment accepted';
  exception when serialization_failure then null; end;
  begin
    perform nama_commercial.publish_policy('commercial-fixture',org,0,'legacy',null,'{"okr":true}');
    raise exception 'Stale publication accepted';
  exception when serialization_failure then null; end;
  perform nama_commercial.publish_policy('commercial-fixture',org,1,'unavailable',null,'{}');
  if nama_commercial.available(org,'kpi') then raise exception 'Invalid refresh retained KPI'; end if;
end $$;
