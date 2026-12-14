set role authenticated;
set request.jwt.claims='{"sub":"00000000-0000-0000-0000-000000000001","session_id":"10000000-0000-0000-0000-000000000001"}';
do $$
declare a text := '30000000-0000-0000-0000-000000000001:20000000-0000-0000-0000-000000000001:k';
        b text := '30000000-0000-0000-0000-000000000001:20000000-0000-0000-0000-000000000002:k';
begin
 if public.nama_demo_kpi_record_v110('k',a,'2026-10-12',75,0,'TARGET')<>1
  or public.nama_demo_kpi_record_v110('k',a,'2026-10-13',80,1,'TARGET')<>2
  or public.nama_demo_kpi_record_v110('k',b,'2026-10-12',96,0,'TARGET')<>1 then raise exception 'Revision not appended'; end if;
 begin
  perform public.nama_demo_kpi_record_v110('k',a,'2026-10-13',85,1,'TARGET');
  raise exception 'stale edit unexpectedly succeeded';
 exception when serialization_failure then null; end;
 begin
  perform public.nama_demo_kpi_import_v110(jsonb_build_array(
    jsonb_build_object('kpi_id','k','subject_id',b,'date','2026-10-20','value',82),
    jsonb_build_object('kpi_id','k','subject_id','invalid','date','2026-10-20','value',82)));
  raise exception 'invalid batch unexpectedly succeeded';
 exception when invalid_parameter_value then null; end;
 if jsonb_array_length(public.nama_demo_kpi_readings_v110())<>2 then raise exception 'failed batch persisted'; end if;
 if public.nama_demo_kpi_import_v110(jsonb_build_array(
    jsonb_build_object('kpi_id','k','subject_id',a,'date','2026-10-20','value',79)))<>1
    then raise exception 'import failed'; end if;
end $$;
