-- Run after the account lifecycle bootstrap and disposable KPI fixture.
begin;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000001","email":"admin@nama-demo.example","session_id":"10000000-0000-0000-0000-000000000001","app_metadata":{"nama_demo_admin":true}}',true);
do $$ begin
 if public.nama_home_read() is not null then raise exception 'expected missing';end if;
 perform public.nama_home_save(0,'[]');
 if public.nama_home_read()->>'revision'<>'1' then raise exception 'save failed';end if;
 begin perform public.nama_home_save(0,'[]');raise exception 'stale overwrite'; exception when serialization_failure then null;end;
 begin perform public.nama_home_save(1,'[{"id":"a","kind":"unknown"}]');raise exception 'invalid accepted';exception when invalid_parameter_value then null;end;
 begin insert into public.nama_demo_home values(auth.uid(),'fixture',2,'[]');raise exception 'direct write';exception when insufficient_privilege then null;end;
end $$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000003","email":"viewer@nama-demo.example","session_id":"10000000-0000-0000-0000-000000000003","app_metadata":{"nama_demo_viewer":true}}',true);
do $$ begin
 if public.nama_home_read() is not null then raise exception 'cross account leak';end if;
 if exists(select from public.nama_demo_home) then raise exception 'RLS leak';end if;
 perform public.nama_home_save(0,'[]');
end $$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000001","session_id":"90000000-0000-0000-0000-000000000001"}',true);
do $$ begin
 begin perform public.nama_home_read();raise exception 'invalid session read';exception when insufficient_privilege then null;end;
 begin perform public.nama_home_save(1,'[]');raise exception 'invalid session write';exception when insufficient_privilege then null;end;
end $$;
rollback;
