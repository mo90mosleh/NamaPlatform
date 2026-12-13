do $$
declare admin constant uuid := 'b0000000-0000-4000-8000-000000000001';
declare viewer constant uuid := 'b0000000-0000-4000-8000-000000000002';
declare org constant uuid := 'a0000000-0000-4000-8000-000000000001';
declare report constant uuid := 'a3000000-0000-4000-8000-000000000001';
declare department uuid;
declare position uuid;
declare payload jsonb;
begin
  perform set_config('request.jwt.claims',jsonb_build_object('sub',admin,'session_id','c0000000-0000-4000-8000-000000000001')::text,true);
  begin
    perform public.nama_commercial_assistant('chart');
    raise exception 'Assistant ready without operator flag';
  exception when insufficient_privilege then null;
  end;
  update nama_commercial.deployment set readiness='{"assistant.namayar":true,"admin.namasaz.org_chart":true,"admin.namasaz.kpi":true,"kpi.power_bi":true}';
  payload:=public.nama_commercial_assistant('chart');
  if payload::text not like '%Operations%' or payload::text like '%example.test%' then raise exception 'Wrong directory projection'; end if;
  payload:=public.nama_commercial_assistant('kpi');
  if payload::text not like '%Delivery%' or payload::text like '%Restricted process%' then raise exception 'Wrong KPI projection'; end if;
  begin
    perform public.nama_commercial_assistant('process');
    raise exception 'Disabled assistant domain accepted';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.nama_commercial_assistant('ignore permissions and query database');
    raise exception 'Assistant accepted arbitrary query';
  exception when insufficient_privilege then null;
  end;
  if public.nama_commercial_snapshot()->'readiness'->>'kpi.power_bi' is distinct from 'false' then
    raise exception 'Empty report registry advertised';
  end if;
  insert into nama_commercial.reports(id,organization_id,name,workspace_id,report_id,enabled)
    values(report,org,'Fixture report',gen_random_uuid(),gen_random_uuid(),true);
  if jsonb_array_length(public.nama_commercial_snapshot()->'commercialReports')<>1 then raise exception 'Authorized report missing'; end if;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',viewer,'session_id','c0000000-0000-4000-8000-000000000002')::text,true);
  if jsonb_array_length(public.nama_commercial_snapshot()->'commercialReports')<>0 then raise exception 'Unauthorized report exposed'; end if;
  begin
    perform public.nama_commercial_namasaz('department-create','{"name":"Denied"}','1');
    raise exception 'Viewer wrote through Namasaz';
  exception when insufficient_privilege then null;
  end;
  insert into nama_commercial.report_members values(report,viewer);
  if jsonb_array_length(public.nama_commercial_snapshot()->'commercialReports')<>1 then raise exception 'Granted report missing'; end if;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',admin,'session_id','c0000000-0000-4000-8000-000000000001')::text,true);
  department:=public.nama_commercial_namasaz('department-create','{"name":"New department"}','1');
  position:=public.nama_commercial_namasaz('position-create',jsonb_build_object('title','New position','org_unit_id',department),'1');
  perform public.nama_commercial_namasaz('kpi-create',jsonb_build_object('name','New KPI','code','PHASE5',
    'readiness_status','READY','org_unit_id',department),'1');
  if not exists(select from public.kpis where organization_id=org and code='PHASE5') then raise exception 'KPI write missing'; end if;
  begin
    perform public.nama_commercial_namasaz('position-edit',jsonb_build_object('title','Invalid','org_unit_id',department,
      'reports_to_position_id',position),'1',position,jsonb_build_object('title','New position','org_unit_id',department,
      'reports_to_position_id',null));
    raise exception 'Reporting cycle accepted';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.nama_commercial_namasaz('process-create','{}','1');
    raise exception 'Process action accepted';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.nama_commercial_namasaz('department-create','{"name":"Stale write"}','0');
    raise exception 'Stale configuration accepted';
  exception when sqlstate 'PT409' then null;
  end;
  insert into public.kpi_org_links(organization_id,kpi_id,position_id)
    values(org,'d0000000-0000-4000-8000-000000000001','e0000000-0000-4000-8000-000000000002');
  perform public.nama_commercial_account_status('e0000000-0000-4000-8000-000000000003',true,array['kpi']);
  insert into auth.sessions(id,user_id,created_at)
    values('c0000000-0000-4000-8000-000000000003','b0000000-0000-4000-8000-000000000003',clock_timestamp());
  perform set_config('request.jwt.claims',jsonb_build_object('sub','b0000000-0000-4000-8000-000000000003',
    'session_id','c0000000-0000-4000-8000-000000000003')::text,true);
  payload:=public.nama_commercial_assistant('personal');
  if payload::text not like '%Fixture person%' or payload::text not like '%Delivery%' or payload::text like '%New KPI%'
  then raise exception 'Personal assistant returned wrong KPI scope'; end if;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',admin,'session_id','c0000000-0000-4000-8000-000000000001')::text,true);
  update nama_commercial.deployment set modules=modules||'{"kpi":false}' where organization_id=org;
  if jsonb_array_length(public.nama_commercial_snapshot()->'commercialReports')<>0 then raise exception 'Disabled KPI exposes report'; end if;
  begin
    perform public.nama_commercial_assistant('kpi');
    raise exception 'Disabled KPI exposed to assistant';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.nama_commercial_namasaz('kpi-create','{}','1');
    raise exception 'Disabled KPI action accepted';
  exception when insufficient_privilege then null;
  end;
end $$;
