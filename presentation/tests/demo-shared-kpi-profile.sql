begin;
set local role authenticated;
set local request.jwt.claims='{"sub":"00000000-0000-0000-0000-000000000001","session_id":"10000000-0000-0000-0000-000000000001"}';
do $$
declare id text; v jsonb := '{
"code":"DEMO-FIXTURE-ONLY","name":"Replacement KPI","preferred_direction":"LOWER","unit":"hours",
"frequency":"ماهانه","readiness_status":"READY","level":"POSITION",
"scope_ids":["30000000-0000-0000-0000-000000000001"]}';
        s text;
begin
 id:=public.nama_demo_kpi_save_profile_v110(v);
 if not public.nama_demo_kpi_catalog_v110()->'kpis' @> jsonb_build_array(jsonb_build_object('id',id,'unit','hours'))
   then raise exception 'shared definition not found'; end if;
 s:='30000000-0000-0000-0000-000000000001:20000000-0000-0000-0000-000000000001:'||id;
 if public.nama_demo_kpi_record_v110(id,s,'2026-10-12',75,0,'TARGET')<>1 then raise exception 'new definition failed'; end if;
 begin
   perform public.nama_demo_kpi_save_profile_v110(v,id,null);
   raise exception 'stale edit unexpectedly succeeded';
 exception when serialization_failure then null; end;
end $$;
rollback;
