reset role;
begin;
set local role authenticated;
set local request.jwt.claims='{"sub":"00000000-0000-0000-0000-000000000001","session_id":"10000000-0000-0000-0000-000000000001"}';
do $$
declare
  cfg jsonb := '{"organization":"fixture","revision":0,"levels":[{"id":"50000000-0000-0000-0000-000000000001","title":"مدیریت"}],"bindings":{"30000000-0000-0000-0000-000000000001":"50000000-0000-0000-0000-000000000001"}}';
  batch jsonb := '[{"subject_id":"30000000-0000-0000-0000-000000000001:20000000-0000-0000-0000-000000000001:k","kpi_id":"k","expected":1,"frequency":"ماهانه","date":"2026-09-23","value":0}]';
begin
  if public.nama_demo_chart_settings(cfg)<>cfg||'{"revision":1}'::jsonb then raise exception 'missing levels'; end if;
  begin perform public.nama_demo_chart_settings(cfg); raise exception 'stale'; exception when serialization_failure then null; end;
  begin perform public.nama_demo_chart_settings(cfg||'{"organization":"foreign"}'); raise exception 'tenant'; exception when insufficient_privilege then null; end;
  begin perform public.nama_demo_chart_settings(cfg||'{"revision":1,"bindings":{"foreign":"50000000-0000-0000-0000-000000000001"}}'); raise exception 'foreign position'; exception when invalid_parameter_value then null; end;
  begin perform public.nama_demo_chart_settings(cfg||'{"revision":1,"levels":[]}'); raise exception 'orphan'; exception when foreign_key_violation then null; end;
  begin perform public.nama_demo_import_actuals('foreign',batch); raise exception 'tenant'; exception when insufficient_privilege then null; end;
  begin perform public.nama_demo_import_actuals('fixture',batch||batch); raise exception 'duplicate'; exception when serialization_failure then null; end;
  begin perform public.nama_demo_import_actuals('fixture',batch||jsonb_set(batch,'{0,subject_id}','"foreign"')); raise exception 'subject'; exception when serialization_failure then null; end;
  begin perform public.nama_demo_import_actuals('fixture',jsonb_set(batch,'{0,date}','"2026-09-24"')); raise exception 'period'; exception when serialization_failure then null; end;
  if public.nama_demo_import_actuals('fixture',batch)<>1 then raise exception 'correction'; end if;
  begin perform public.nama_demo_import_actuals('fixture',batch); raise exception 'conflict'; exception when serialization_failure then null; end;
end $$;
set local request.jwt.claims='{"sub":"00000000-0000-0000-0000-000000000003","session_id":"10000000-0000-0000-0000-000000000003"}';
do $$ begin
  if public.nama_demo_chart_settings()->>'revision'<>'1' or not public.nama_demo_kpi_readings_v110() @> '[{"kind":"ACTUAL","revision":2,"revisions":[{"value":79},{"value":0}]}]' then raise exception 'missing history'; end if;
  begin perform public.nama_demo_chart_settings('{}'); raise exception 'viewer'; exception when insufficient_privilege then null; end;
  begin perform public.nama_demo_import_actuals('fixture','[]'); raise exception 'viewer import'; exception when insufficient_privilege then null; end;
  begin perform * from nama_demo_private.chart_levels; raise exception 'RLS'; exception when insufficient_privilege then null; end;
end $$;
rollback;
