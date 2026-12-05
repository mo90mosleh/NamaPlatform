begin;
insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data) values
 ('00000000-0000-0000-0000-000000000001','admin@nama-demo.example',now(),'{"nama_demo_admin":true}'),
 ('00000000-0000-0000-0000-000000000002','person@example.org',now(),'{}'),
 ('00000000-0000-0000-0000-000000000003','viewer@nama-demo.example',now(),'{"nama_demo_viewer":true}');
insert into auth.sessions values
 ('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000001',null),
 ('10000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000002',null),
 ('10000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000003',null);
insert into public.persons values ('20000000-0000-0000-0000-000000000001'),('20000000-0000-0000-0000-000000000002');
insert into public.nama_demo_accounts(person_id,email,username,user_id) values
 ('20000000-0000-0000-0000-000000000001','person@example.org','person-one','00000000-0000-0000-0000-000000000002');
do $$
begin
  if (select active from public.nama_demo_accounts where username='person-one') then
    raise exception 'account defaults to active';
  end if;
  begin
    insert into public.nama_demo_accounts(person_id,email,username)
      values('20000000-0000-0000-0000-000000000002','another@example.org','person-one');
    raise exception 'duplicate username was accepted';
  exception when unique_violation then null; end;
  begin
    insert into public.nama_demo_accounts(person_id,email,username)
      values('20000000-0000-0000-0000-000000000001','another@example.org','person-two');
    raise exception 'duplicate person was accepted';
  exception when unique_violation then null; end;
  begin
    delete from public.persons where id='20000000-0000-0000-0000-000000000001';
    raise exception 'linked person deleted';
  exception when foreign_key_violation then null; end;
end
$$;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000002","session_id":"10000000-0000-0000-0000-000000000002","app_metadata":{"nama_demo_admin":true},"email":"admin@nama-demo.example"}';
do $$
begin
  if public.nama_demo_authenticated_snapshot() is not null or
     (public.nama_demo_session_access()->>'admin')::boolean then raise exception 'inactive or forged admin granted access'; end if;
  begin
    update public.nama_demo_accounts set active=true;
    raise exception 'browser could activate account';
  exception when insufficient_privilege then null; end;
  begin
    perform * from public.nama_demo_mail_settings;
    raise exception 'browser could read SMTP settings';
  exception when insufficient_privilege then null; end;
  begin
    perform public.nama_demo_revoke_sessions('00000000-0000-0000-0000-000000000002');
    raise exception 'browser could revoke sessions';
  exception when insufficient_privilege then null; end;
end
$$;
reset role;
update public.nama_demo_accounts set active=true where username='person-one';
-- Exercise the raw RPC under the client role using two authoritative assignments.
insert into public.positions values
 ('30000000-0000-0000-0000-000000000001','First','a24f27f5-7f5d-54b6-9e44-f57f6d6634c9'),
 ('30000000-0000-0000-0000-000000000002','Second',null);
insert into public.assignments select '20000000-0000-0000-0000-000000000001',id from public.positions;
update public.nama_demo_snapshot set data=data || '{
 "persons":[{"display_name":"Employee","avatar_data_url":"portrait"}],
 "nodes":[{"id":"g","kind":"GROUP"},{"id":"p","parent_id":"g","kind":"PROCESS"},{"id":"q","kind":"PROCESS"},{"id":"hidden","kind":"PROCESS"}],
 "governance":{"p":{"raci":[{"roles":{"30000000-0000-0000-0000-000000000001":"C"}}]},"q":{"doa":[{"position":"30000000-0000-0000-0000-000000000002"}]},"hidden":{}},
 "kpis":[{"id":"k"},{"id":"hidden"}],"kpiOrgLinks":[{"kpi_id":"k","position_id":"30000000-0000-0000-0000-000000000002"},{"kpi_id":"hidden","position_id":"outside"}],
 "profiles":[{"process_id":"p"},{"process_id":"hidden"}],"references":[{"process_id":"hidden"}],
 "documents":[{"title":"global"},{"process_id":"hidden"}],"requirements":[{"kpi_id":"hidden"}],
 "links":[{"process_id":"p","kpi_id":"hidden"},{"process_id":"hidden","kpi_id":"k"}],
 "trainingVideos":[{"process_id":"hidden"}],"relations":[{"source_process_id":"p","target_process_id":"hidden"}],
 "okr":{"private":"hidden"},"myGoals":{"private":"hidden"},"unknown":"hidden"
}'::jsonb;
set local role authenticated;
do $$
declare raw jsonb := public.nama_demo_authenticated_snapshot();
begin
 if raw is null or raw::text like '%hidden%' or jsonb_array_length(raw->'nodes')<>3
    or raw->'kpis'<>'[{"id":"k"}]' or raw->'profiles'<>'[{"process_id":"p"}]'
    or raw->'documents'<>'[{"title":"global"}]' or raw#>>'{persons,0,avatar_data_url}'<>'portrait'
    or jsonb_array_length(public.nama_demo_my_goals()->'objectives')<>1
    or exists(select from public.nama_demo_okr) then raise exception 'personal RPC scope mismatch'; end if;
 if has_function_privilege(current_user,'nama_demo_private.snapshot_unchecked()','execute')
    or has_table_privilege(current_user,'public.nama_demo_snapshot','select') then
    raise exception 'raw snapshot path is exposed'; end if;
end $$;
reset role;
delete from public.assignments;
set local role authenticated;
do $$
declare raw jsonb := public.nama_demo_authenticated_snapshot();
begin
 if raw->'nodes' is distinct from '[]'::jsonb or raw->'kpis' is distinct from '[]'::jsonb
    or raw#>>'{persons,0,display_name}' is distinct from 'Employee'
    or raw#>'{access,view_reports}' is distinct from 'false'::jsonb then
    raise exception 'unassigned account scope incorrect'; end if;
end $$;
reset role;
insert into public.assignments select '20000000-0000-0000-0000-000000000001',id from public.positions;
insert into public.nama_demo_position_access(position_id,all_processes,view_reports)
 values ('30000000-0000-0000-0000-000000000001',true,true);
insert into public.nama_demo_position_access(position_id,all_kpis,view_okr,all_current_goals)
 values ('30000000-0000-0000-0000-000000000002',true,true,true);
set local role authenticated;
do $$
declare raw jsonb := public.nama_demo_authenticated_snapshot();
begin
 if jsonb_array_length(raw->'nodes')<>4 or jsonb_array_length(raw->'kpis')<>2
    or raw#>'{access,view_reports}'<>'true' or not exists(select from public.nama_demo_okr)
    or public.nama_demo_my_goals()->'wholeOrg'<>'true' then raise exception 'multi-position grants lost'; end if;
end $$;
set local role authenticated;
do $$
begin
  if public.nama_demo_authenticated_snapshot() is null or
     not (public.nama_demo_session_access()->>'active')::boolean or
     (public.nama_demo_session_access()->>'admin')::boolean then raise exception 'active employee access incorrect'; end if;
end
$$;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000003","session_id":"10000000-0000-0000-0000-000000000003"}';
do $$begin
  if public.nama_demo_authenticated_snapshot()->>'unknown' is distinct from 'hidden' then raise exception 'existing shared viewer blocked'; end if;
end$$;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000001","session_id":"10000000-0000-0000-0000-000000000001"}';
do $$begin
  if public.nama_demo_authenticated_snapshot()->>'unknown' is distinct from 'hidden' or not (public.nama_demo_session_access()->>'admin')::boolean then raise exception 'existing shared admin blocked'; end if;
end$$;
reset role;
set local role service_role;
select public.nama_demo_revoke_sessions('00000000-0000-0000-0000-000000000002');
do $$begin
  if not public.nama_demo_consume_limit('fixture',1) or public.nama_demo_consume_limit('fixture',1) then
    raise exception 'rate limiter did not enforce capacity';
  end if;
end$$;
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000002","session_id":"10000000-0000-0000-0000-000000000002"}';
do $$begin
  if public.nama_demo_authenticated_snapshot() is not null or public.nama_demo_my_goals() is not null or
     exists(select from public.nama_demo_my_positions()) then raise exception 'revoked token retained data access'; end if;
end$$;
rollback;
