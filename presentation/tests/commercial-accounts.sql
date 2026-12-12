-- A second organization is injected only in the disposable fixture to
-- exercise scope rejection against a real foreign person row.
alter table public.organizations drop constraint organizations_singleton_key;
insert into public.organizations(id,name) values('a0000000-0000-4000-8000-000000000099','Other fixture organization');
insert into public.persons(id,organization_id,display_name) values
 ('e0000000-0000-4000-8000-000000000003','a0000000-0000-4000-8000-000000000001','Fixture person'),
 ('e0000000-0000-4000-8000-000000000099','a0000000-0000-4000-8000-000000000099','Other organization person');
insert into public.assignments(organization_id,person_id,position_id)
values('a0000000-0000-4000-8000-000000000001','e0000000-0000-4000-8000-000000000003','e0000000-0000-4000-8000-000000000002');

do $$
declare admin constant uuid := 'b0000000-0000-4000-8000-000000000001';
declare session constant text := 'c0000000-0000-4000-8000-000000000001';
declare person constant uuid := 'e0000000-0000-4000-8000-000000000003';
declare newcomer constant uuid := 'b0000000-0000-4000-8000-000000000003';
declare newcomer_session constant text := 'c0000000-0000-4000-8000-000000000003';
declare payload jsonb;
begin
  if public.nama_commercial_login_options()->>'recovery'<>'false' then raise exception 'Unexpected recovery'; end if;
  update nama_commercial.deployment set account_provider=true;
  if public.nama_commercial_account_provider('limit',p_value=>'fixture')<>'true'::jsonb then raise exception 'Rate limiter failed'; end if;
  perform public.nama_commercial_account_provider('prepare',admin,session,person,p_value=>'fixture-person');
  begin
    perform public.nama_commercial_account_provider('prepare',admin,session,'e0000000-0000-4000-8000-000000000099',p_value=>'foreign-person');
    raise exception 'Foreign or missing person accepted';
  exception when insufficient_privilege then null;
  end;
  perform public.nama_commercial_account_provider('link',admin,session,person,newcomer,'fixture-person');
  begin
    perform public.nama_commercial_account_provider('prepare',admin,session,person,p_value=>'fixture-person');
    raise exception 'Duplicate claim accepted';
  exception when unique_violation then null;
  end;
  if public.nama_commercial_account_provider('lookup',p_value=>'fixture-person') is not null then
    raise exception 'Inactive account returned for login';
  end if;
  if jsonb_array_length(public.nama_commercial_accounts())<>1 then raise exception 'Account association missing'; end if;
  begin
    perform public.nama_commercial_account_status(person,true,array['process']);
    raise exception 'Unentitled grant accepted';
  exception when insufficient_privilege then null;
  end;
  perform public.nama_commercial_account_status(person,true,array['org_chart']);
  update auth.sessions set created_at=clock_timestamp() where user_id=newcomer;
  if public.nama_commercial_account_provider('lookup',p_value=>'fixture-person')->>'email' is null then raise exception 'Active username missing'; end if;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',newcomer,'session_id',newcomer_session)::text,true);
  payload := public.nama_commercial_snapshot();
  if payload->'user'->>'personId' is distinct from person::text or jsonb_array_length(payload->'kpis')<>0
    or payload->'moduleAvailability'->>'org_chart' is distinct from 'true'
  then raise exception 'Wrong person or module permissions'; end if;
  begin
    perform public.nama_commercial_accounts();
    raise exception 'Viewer read account registry';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',admin,'session_id',session)::text,true);
  perform public.nama_commercial_account_status(person,false,array['org_chart']);
  if exists(select from auth.sessions where user_id=newcomer) then raise exception 'Sessions not revoked'; end if;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',newcomer,'session_id',newcomer_session)::text,true);
  begin
    perform public.nama_commercial_snapshot();
    raise exception 'Deactivated session retained access';
  exception when insufficient_privilege then null;
  end;
end $$;

do $$
begin
  if has_function_privilege('authenticated','public.nama_commercial_account_provider(text,uuid,text,uuid,uuid,text)','execute')
     or has_table_privilege('authenticated','nama_commercial.accounts','select') then
    raise exception 'Account private endpoint exposed';
  end if;
end $$;

delete from public.persons where id='e0000000-0000-4000-8000-000000000099';
delete from public.organizations where id='a0000000-0000-4000-8000-000000000099';
alter table public.organizations add constraint organizations_singleton_key unique(singleton);
