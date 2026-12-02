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
  if public.nama_demo_authenticated_snapshot() is null then raise exception 'existing shared viewer blocked'; end if;
end$$;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000001","session_id":"10000000-0000-0000-0000-000000000001"}';
do $$begin
  if not (public.nama_demo_session_access()->>'admin')::boolean then raise exception 'existing shared admin blocked'; end if;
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
