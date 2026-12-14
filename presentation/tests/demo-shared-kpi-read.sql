set role authenticated;
set request.jwt.claims='{"sub":"00000000-0000-0000-0000-000000000001","session_id":"10000000-0000-0000-0000-000000000004"}';
do $$ declare j jsonb:=public.nama_demo_kpi_readings_v110();
begin
 if jsonb_array_length(j)<>3 or not (j @> '[{"kind":"TARGET","revision":2,"start":"2026-09-23","end":"2026-10-22","revisions":[{"value":75},{"value":80}]}]')
   then raise exception 'independent admin session lost history: %',j; end if;
end $$;
set request.jwt.claims='{"sub":"00000000-0000-0000-0000-000000000003","session_id":"10000000-0000-0000-0000-000000000003"}';
do $$ begin
 if jsonb_array_length(public.nama_demo_kpi_readings_v110())<>3 then raise exception 'viewer cannot read'; end if;
 begin
   perform public.nama_demo_kpi_record_v110('k','30000000-0000-0000-0000-000000000001:20000000-0000-0000-0000-000000000001:k','2026-10-12',999,2,'TARGET');
   raise exception 'viewer wrote a reading';
 exception when insufficient_privilege then null; end;
 if has_table_privilege(current_user,'nama_demo_private.kpi_readings_v110','select')
   then raise exception 'private table visible'; end if;
end $$;
set request.jwt.claims='{"sub":"00000000-0000-0000-0000-000000000002","session_id":"10000000-0000-0000-0000-000000000002"}';
do $$ declare j jsonb:=public.nama_demo_kpi_readings_v110();
begin
 if jsonb_array_length(j)<>2 or j::text like '%000000000002:k%' then raise exception 'scope mismatch: %',j; end if;
end $$;
reset role;
delete from auth.sessions where user_id='00000000-0000-0000-0000-000000000002';
set role authenticated;
do $$ begin
 if public.nama_demo_kpi_readings_v110()<>'[]'::jsonb then raise exception 'revoked session still reads'; end if;
end $$;
reset role;
set role anon;
do $$ begin
 if has_function_privilege(current_user,'public.nama_demo_kpi_readings_v110(text)','execute')
   then raise exception 'unauthenticated call possible'; end if;
end $$;
