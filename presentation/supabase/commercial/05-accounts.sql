begin;
alter table nama_commercial.deployment
  add column account_provider boolean not null default false,
  add column account_recovery boolean not null default false;
create function public.nama_commercial_login_options()
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('provider',account_provider,'recovery',account_provider and account_recovery)
    from nama_commercial.deployment
$$;
revoke all on function public.nama_commercial_login_options() from public,anon,authenticated;
grant execute on function public.nama_commercial_login_options() to anon,authenticated;
create table nama_commercial.accounts (
  organization_id uuid not null references nama_commercial.deployment(organization_id),
  person_id uuid not null,
  user_id uuid not null unique references auth.users(id) on delete restrict,
  username text not null unique check(username ~ '^[a-z0-9][a-z0-9_.-]{2,63}$'),
  active boolean not null default false,
  activated_at timestamptz not null default clock_timestamp(),
  modules text[] not null default '{}' check(modules <@ array['org_chart','kpi','kpi.power_bi']),
  primary key (organization_id, person_id),
  foreign key (organization_id,person_id) references public.persons(organization_id,id)
);
create table nama_commercial.account_limits(bucket text primary key, window_start timestamptz not null, hits integer not null);
alter table nama_commercial.accounts enable row level security;
alter table nama_commercial.account_limits enable row level security;

create or replace function nama_commercial.member()
returns table(org uuid, actor uuid, role text, email text)
language sql stable set search_path = '' as $$
  select m.organization_id,u.id,m.role,u.email
  from public.portal_memberships m
  join nama_commercial.deployment d on d.organization_id=m.organization_id
  join auth.users u on u.id=m.user_id
  join auth.sessions s on s.user_id=u.id and s.id::text=auth.jwt()->>'session_id'
  left join nama_commercial.accounts a on a.user_id=u.id
  where m.user_id=auth.uid() and u.email_confirmed_at is not null
    and (u.banned_until is null or u.banned_until <= now())
    and (s.not_after is null or s.not_after > now())
    and (a.user_id is null or (a.organization_id=m.organization_id and a.active and m.role='VIEWER' and s.created_at>=a.activated_at))
$$;

create function nama_commercial.account_admin()
returns uuid language plpgsql set search_path = '' as $$
declare scope uuid;
begin
  select org into scope from nama_commercial.member() where role='ADMIN';
  if not found then raise exception 'Account administration denied' using errcode='42501'; end if;
  perform 1 from nama_commercial.deployment where organization_id=scope for update;
  if not exists(select from nama_commercial.member() where role='ADMIN' and org=scope)
  then raise exception 'Account administration denied' using errcode='42501'; end if;
  return scope;
end $$;

create function public.nama_commercial_accounts()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare scope uuid := nama_commercial.account_admin();
begin
  perform set_config('response.headers','[{"Cache-Control":"no-store, private"}]',true);
  return coalesce((select jsonb_agg(jsonb_build_object('personId',a.person_id,'username',a.username,
    'active',a.active,'modules',a.modules) order by a.username) from nama_commercial.accounts a
    where a.organization_id=scope),'[]');
end $$;

create function public.nama_commercial_account_status(p_person uuid,p_active boolean,p_modules text[])
returns void language plpgsql security definer set search_path = '' as $$
declare scope uuid := nama_commercial.account_admin();
declare target uuid;
begin
  if p_active is null or p_modules is null or array_position(p_modules,null) is not null
     or not p_modules <@ array['org_chart','kpi','kpi.power_bi']
     or ('kpi.power_bi'=any(p_modules) and not 'kpi'=any(p_modules))
     or exists(select from unnest(p_modules) m where not nama_commercial.available(scope,m))
  then raise exception 'Account grants unavailable' using errcode='42501'; end if;
  select a.user_id into target from nama_commercial.accounts a
  join public.portal_memberships m on m.organization_id=a.organization_id and m.user_id=a.user_id
  where a.organization_id=scope and a.person_id=p_person and m.role='VIEWER' for update of a,m;
  if not found then raise exception 'Account unavailable' using errcode='42501'; end if;
  update nama_commercial.accounts set active=p_active,modules=p_modules,
    activated_at=case when p_active and not active then clock_timestamp() else activated_at end
    where user_id=target;
  if not p_active then delete from auth.sessions where user_id=target; end if;
end $$;

-- JWT verification at the Edge supplies both actor and session to privileged provider workflows.
create function nama_commercial.provider_identity(p_actor uuid,p_session text)
returns table(org uuid, actor uuid, role text, email text) language plpgsql set search_path='' as $$
begin
  perform set_config('request.jwt.claims',jsonb_build_object('sub',p_actor,'session_id',p_session)::text,true);
  return query select * from nama_commercial.member();
end $$;

create function public.nama_commercial_account_provider(
  p_action text, p_actor uuid default null, p_session text default null,
  p_person uuid default null,p_user uuid default null,p_value text default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare identity record;
declare target record;
declare within_limit boolean;
begin
  if not exists(select from nama_commercial.deployment where account_provider)
  then raise exception 'Account provider unavailable' using errcode='42501'; end if;
  if p_action='recovery-ready' then
    return to_jsonb(coalesce((select account_recovery from nama_commercial.deployment),false));
  end if;
  if p_action='limit' then
    insert into nama_commercial.account_limits as limits values(p_value,now(),1)
    on conflict(bucket) do update set
      hits=case when limits.window_start<now()-interval '15 minutes' then 1 else limits.hits+1 end,
      window_start=case when limits.window_start<now()-interval '15 minutes' then now() else limits.window_start end
    returning hits<=15 into within_limit;
    return to_jsonb(within_limit);
  elsif p_action='lookup' then
    return (select jsonb_build_object('email',u.email) from nama_commercial.accounts a join auth.users u on u.id=a.user_id
      where a.active and a.username=p_value);
  end if;
  select * into identity from nama_commercial.provider_identity(p_actor,p_session);
  if not found then raise exception 'Session required' using errcode='42501'; end if;
  if p_action='self' then return jsonb_build_object('email',identity.email,'user',identity.actor); end if;
  if p_action='revoke' then
    delete from auth.sessions where user_id=identity.actor and id::text<>p_session;
    return '{}';
  end if;
  if identity.role<>'ADMIN' then raise exception 'Administrator required' using errcode='42501'; end if;
  perform nama_commercial.account_admin();
  if not exists(select from public.persons where organization_id=identity.org and id=p_person)
  then raise exception 'Person unavailable' using errcode='42501'; end if;
  if p_action in ('prepare','link') then
    if exists(select from nama_commercial.accounts where organization_id=identity.org and (person_id=p_person or username=p_value))
    then raise exception 'Account already exists' using errcode='23505'; end if;
    if p_action='link' then
      if exists(select from public.portal_memberships where user_id=p_user)
      then raise exception 'Account already linked' using errcode='42501'; end if;
      insert into public.portal_memberships(organization_id,user_id,role) values(identity.org,p_user,'VIEWER');
      insert into nama_commercial.accounts(organization_id,person_id,user_id,username)
      values(identity.org,p_person,p_user,p_value);
    end if;
    return '{}';
  elsif p_action in ('reset-target','reset-revoke') then
    select a.user_id,u.email into target from nama_commercial.accounts a
    join public.portal_memberships m on m.organization_id=a.organization_id and m.user_id=a.user_id
    join auth.users u on u.id=a.user_id
    where a.person_id=p_person and a.organization_id=identity.org and m.role='VIEWER';
    if not found then raise exception 'Account unavailable' using errcode='42501'; end if;
    if p_action='reset-revoke' then delete from auth.sessions where user_id=target.user_id; end if;
    return jsonb_build_object('user',target.user_id,'email',target.email);
  end if;
  raise exception 'Unsupported action' using errcode='22023';
end $$;

-- Keep the Phase 4 projection inaccessible except through the scoped wrapper.
alter function public.nama_commercial_snapshot() set schema nama_commercial;
revoke all on function nama_commercial.nama_commercial_snapshot() from public,anon,authenticated;
create function public.nama_commercial_snapshot()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare identity record;
declare account nama_commercial.accounts%rowtype;
declare payload jsonb;
declare modules jsonb;
begin
  select * into identity from nama_commercial.member();
  if not found then raise exception 'Membership required' using errcode='42501'; end if;
  payload := nama_commercial.nama_commercial_snapshot();
  select * into account from nama_commercial.accounts where organization_id=identity.org and user_id=identity.actor;
  payload := payload || jsonb_build_object('accountProvider',
    (select account_provider from nama_commercial.deployment where organization_id=identity.org));
  if not found then return payload; end if;
  select coalesce(jsonb_object_agg(key,value),'{}') into modules from jsonb_each(payload->'moduleAvailability')
  where key=any(account.modules) or key in ('core.tours','core.feedback','assistant.namayar');
  payload := payload || jsonb_build_object('moduleAvailability',modules,'user',(payload->'user') ||
    jsonb_build_object('personId',account.person_id,'name',(select display_name from public.persons
      where organization_id=identity.org and id=account.person_id)),
    'nodes','[]'::jsonb,'profiles','[]'::jsonb,'relations','[]'::jsonb,'documents','[]'::jsonb,
    'references','[]'::jsonb,'links','[]'::jsonb,'okr',null);
  if not (modules->'kpi'='true'::jsonb) or not modules ? 'kpi' then
    payload := payload || '{"kpis":[],"kpiOrgLinks":[],"requirements":[],"kpiMonitoring":null}'::jsonb;
  end if;
  return payload;
end $$;

revoke all on all functions in schema nama_commercial from public,anon,authenticated;
revoke all on function public.nama_commercial_account_provider(text,uuid,text,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.nama_commercial_account_provider(text,uuid,text,uuid,uuid,text) to service_role;
grant execute on function public.nama_commercial_snapshot(), public.nama_commercial_accounts(),
  public.nama_commercial_account_status(uuid,boolean,text[]) to authenticated;
commit;
