set role authenticated;
set request.jwt.claims='{"sub":"b0000000-0000-4000-8000-000000000001","session_id":"c0000000-0000-4000-8000-000000000001"}';
do $$
declare snapshot jsonb := public.nama_commercial_snapshot();
begin
  if snapshot->'kpiMonitoring' <> 'null'::jsonb or jsonb_array_length(snapshot->'nodes')<>0
    or jsonb_array_length(snapshot->'units')<>1 then raise exception 'Missing config did not fail closed'; end if;
  if has_table_privilege('authenticated','public.kpis','SELECT')
    or has_table_privilege('authenticated','public.legacy_process_view','SELECT')
    or has_table_privilege('anon','public.nama_demo_okr','SELECT')
    or has_function_privilege('authenticated','public.nama_demo_authenticated_snapshot()','EXECUTE')
    or has_column_privilege('authenticated','public.organizations','name','UPDATE')
    or has_schema_privilege('authenticated','nama_commercial','USAGE')
    then raise exception 'Legacy grant remained open'; end if;
  begin
    perform public.nama_commercial_record_kpi('d0000000-0000-4000-8000-000000000001','actual','2026-03-15','2026-03-15',91,0);
    raise exception 'Missing config allowed writes';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

select nama_commercial.publish_policy('commercial-fixture','a0000000-0000-4000-8000-000000000001',2,'configured','restricted',
  '{"org_chart":true,"kpi":true}');
set role authenticated;
set request.jwt.claims='{"sub":"b0000000-0000-4000-8000-000000000001","session_id":"c0000000-0000-4000-8000-000000000001"}';
do $$
declare
  snapshot jsonb := public.nama_commercial_snapshot();
  kpi_id uuid;
begin
  if jsonb_array_length(snapshot->'nodes')<>0 or jsonb_array_length(snapshot->'links')<>0 or snapshot->'okr'<>'null'::jsonb then
    raise exception 'Disabled process or OKR data transmitted';
  end if;
  kpi_id := public.nama_commercial_save_kpi('{"code":"SUB","name":"Standalone","org_unit_id":"e0000000-0000-4000-8000-000000000001","readiness_status":"READY"}');
  perform public.nama_commercial_record_kpi(kpi_id,'target','2026-03-01','2026-03-31',85,0,'HIGHER');
  perform public.nama_commercial_record_kpi(kpi_id,'actual','2026-03-15','2026-03-15',90,0);
  begin
    update public.process_nodes set name='Blocked';
    raise exception 'Direct Process write passed';
  exception when insufficient_privilege then null; end;
  begin
    update public.nama_demo_okr set portfolio='{}';
    raise exception 'Direct OKR write passed';
  exception when insufficient_privilege then null; end;
end $$;

set request.jwt.claims='{"sub":"b0000000-0000-4000-8000-000000000002","session_id":"c0000000-0000-4000-8000-000000000002"}';
do $$
declare snapshot jsonb := public.nama_commercial_snapshot();
begin
  if not snapshot->'kpiMonitoring'->'targets' @> '[{"revisions":[{"value":85}]}]' then raise exception 'Shared target missing'; end if;
  if not snapshot->'kpiMonitoring'->'measurements' @> '[{"revisions":[{"value":90}]}]' then raise exception 'Shared actual missing'; end if;
  begin
    perform public.nama_commercial_record_kpi('d0000000-0000-4000-8000-000000000001','actual','2026-04-15','2026-04-15',92,0);
    raise exception 'Viewer permission bypass';
  exception when insufficient_privilege then null; end;
  begin
    update nama_commercial.deployment set modules='{"process":true}';
    raise exception 'Viewer edited entitlement';
  exception when insufficient_privilege then null; end;
end $$;
set request.jwt.claims='{"sub":"b0000000-0000-4000-8000-000000000003","session_id":"c0000000-0000-4000-8000-000000000003"}';
do $$ begin
  perform public.nama_commercial_snapshot();
  raise exception 'Nonmember saw data';
exception when insufficient_privilege then null; end $$;
set request.jwt.claims='{"sub":"b0000000-0000-4000-8000-000000000001","session_id":"c0000000-0000-4000-8000-000000000002"}';
do $$ begin
  perform public.nama_commercial_snapshot();
  raise exception 'Another user session was accepted';
exception when insufficient_privilege then null; end $$;
reset role;

select nama_commercial.publish_policy('commercial-fixture','a0000000-0000-4000-8000-000000000001',3,'configured','all',
  '{"org_chart":true,"kpi":true,"process":true,"okr":true}');
set role authenticated;
set request.jwt.claims='{"sub":"b0000000-0000-4000-8000-000000000001","session_id":"c0000000-0000-4000-8000-000000000001"}';
do $$
declare snapshot jsonb := public.nama_commercial_snapshot();
begin
  if jsonb_array_length(snapshot->'nodes')<>2 or jsonb_array_length(snapshot->'links')<>1
    or snapshot#>>'{okr,portfolio,checkins,0,id}' is distinct from 'original'
    or snapshot#>>'{okr,portfolio,keyResults,0,kpiId}' is distinct from 'd0000000-0000-4000-8000-000000000001'
    then raise exception 'Reactivation lost resources or relationships'; end if;
end $$;
set request.jwt.claims='{"sub":"b0000000-0000-4000-8000-000000000002","session_id":"c0000000-0000-4000-8000-000000000002"}';
do $$
declare snapshot jsonb := public.nama_commercial_snapshot();
begin
  if jsonb_array_length(snapshot->'nodes')<>1 or snapshot->'okr'<>'null'::jsonb then raise exception 'Full config bypassed user permission'; end if;
end $$;
reset role;
select nama_commercial.publish_policy('commercial-fixture','a0000000-0000-4000-8000-000000000001',4,'configured','okr-only','{"okr":true}');
set role authenticated;
set request.jwt.claims='{"sub":"b0000000-0000-4000-8000-000000000001","session_id":"c0000000-0000-4000-8000-000000000001"}';
do $$
declare snapshot jsonb := public.nama_commercial_snapshot();
begin
  if snapshot#>>'{okr,portfolio,keyResults,0,id}' is distinct from 'kr'
    or snapshot#>>'{okr,portfolio,keyResults,0,kpiId}' is not null
    or snapshot#>'{okr,portfolio,objectives,0,processIds}' is not null then raise exception 'OKR independence or link filtering failed'; end if;
end $$;
reset role;
