-- Dedicated commercial database only. Install after all base grants.
begin;
-- Commercial PostgREST is RPC-only. Remove older table, view, sequence, routine,
-- and column grants before exposing the scoped RPC allowlist.
revoke all on all tables in schema public from public, anon, authenticated;
revoke all on all sequences in schema public from public, anon, authenticated;
revoke all on all routines in schema public from public, anon, authenticated;
do $$
declare grant_row record;
begin
  for grant_row in
    select distinct table_name,column_name from information_schema.column_privileges
    where table_schema='public' and grantee in ('PUBLIC','anon','authenticated')
  loop
    execute format('revoke all (%I) on public.%I from public, anon, authenticated',
      grant_row.column_name,grant_row.table_name);
  end loop;
  if to_regnamespace('nama_demo_private') is not null then
    execute 'revoke all on schema nama_demo_private from public, anon, authenticated';
  end if;
end $$;
revoke all on schema portal_auth from public, anon, authenticated;
revoke create on schema public from public, anon, authenticated;
grant usage on schema public to authenticated;
alter default privileges in schema public revoke all on tables from public, anon, authenticated;
-- PUBLIC's routine execute default is global for the migration owner.
alter default privileges revoke execute on functions from public, anon, authenticated;

create function nama_commercial.member()
returns table(org uuid, actor uuid, role text, email text)
language sql stable set search_path = '' as $$
  select m.organization_id,u.id,m.role,u.email
  from public.portal_memberships m
  join nama_commercial.deployment d on d.organization_id=m.organization_id
  join auth.users u on u.id=m.user_id
  join auth.sessions s on s.user_id=u.id and s.id::text=auth.jwt()->>'session_id'
  where m.user_id=auth.uid() and u.email_confirmed_at is not null
    and (u.banned_until is null or u.banned_until <= now())
    and (s.not_after is null or s.not_after > now())
$$;

create function nama_commercial.require_kpi_writer()
returns table(org uuid, actor uuid) language plpgsql set search_path = '' as $$
declare identity record;
begin
  select * into identity from nama_commercial.member();
  if not found or identity.role <> 'ADMIN' then
    raise exception 'KPI write denied' using errcode = '42501';
  end if;
  -- Serialize beginning of writes with policy publication. The check is
  -- separate from the lock so it uses the newly committed policy if it waited.
  perform 1 from nama_commercial.deployment where organization_id=identity.org for share;
  perform 1 from public.portal_memberships m
    join auth.users u on u.id=m.user_id
    join auth.sessions s on s.user_id=u.id and s.id::text=auth.jwt()->>'session_id'
    where m.organization_id=identity.org and m.user_id=identity.actor and m.role='ADMIN'
      and u.email_confirmed_at is not null and (u.banned_until is null or u.banned_until <= now())
      and (s.not_after is null or s.not_after > now())
    for share of m,u,s;
  if not found or not nama_commercial.available(identity.org,'kpi') then
    raise exception 'KPI write denied' using errcode = '42501';
  end if;
  return query select identity.org,identity.actor;
end $$;

create function public.nama_commercial_record_kpi(
  p_kpi uuid, p_kind text, p_start date, p_end date, p_value numeric,
  p_expected integer, p_direction text default null, p_note text default null
) returns integer language plpgsql security definer set search_path = '' as $$
declare identity record;
begin
  select * into identity from nama_commercial.require_kpi_writer();
  return nama_commercial.record_kpi(identity.org,identity.actor,p_kpi,p_kind,p_start,p_end,p_value,
    p_direction,p_note,p_expected);
end $$;

create function public.nama_commercial_save_kpi(p_profile jsonb, p_id uuid default null, p_expected timestamptz default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  identity record;
  unit_id uuid := nullif(p_profile->>'org_unit_id','')::uuid;
  position_id_value uuid := nullif(p_profile->>'position_id','')::uuid;
  existing public.kpis%rowtype;
begin
  select * into identity from nama_commercial.require_kpi_writer();
  if num_nonnulls(unit_id,position_id_value) <> 1
    or (unit_id is not null and not exists(select from public.org_units where organization_id=identity.org and id=unit_id))
    or (position_id_value is not null and not exists(select from public.positions where organization_id=identity.org and id=position_id_value))
    or coalesce(length(btrim(p_profile->>'name')),0) not between 1 and 150
    or coalesce(length(btrim(p_profile->>'code')),0) not between 1 and 50
    or length(p_profile::text) > 16000
  then raise exception 'Invalid KPI profile' using errcode = '22023'; end if;
  if p_id is null then
    insert into public.kpis(organization_id,code,name,description,formula_text,unit,frequency,data_source,readiness_status)
    values(identity.org,btrim(p_profile->>'code'),btrim(p_profile->>'name'),p_profile->>'description',p_profile->>'formula_text',
      p_profile->>'unit',p_profile->>'frequency',p_profile->>'data_source',p_profile->>'readiness_status')
    returning id into p_id;
  else
    select * into existing from public.kpis where organization_id=identity.org and id=p_id and archived_at is null for update;
    if not found then raise exception 'KPI unavailable' using errcode = '42501'; end if;
    if existing.updated_at is distinct from p_expected then
      raise exception 'KPI revision conflict' using errcode = 'PT409';
    end if;
    update public.kpis set code=btrim(p_profile->>'code'), name=btrim(p_profile->>'name'),
      description=p_profile->>'description',formula_text=p_profile->>'formula_text',unit=p_profile->>'unit',
      frequency=p_profile->>'frequency',data_source=p_profile->>'data_source',readiness_status=p_profile->>'readiness_status',
      updated_at=clock_timestamp()
    where organization_id=identity.org and id=p_id;
  end if;
  -- Existing ownership links may be plural. Add the submitted link without
  -- discarding other owners or changing Process and OKR relationships.
  insert into public.kpi_org_links(organization_id,kpi_id,org_unit_id,position_id)
    values(identity.org,p_id,unit_id,position_id_value) on conflict do nothing;
  return p_id;
end $$;

create function nama_commercial.monitoring(p_org uuid)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'targets', coalesce((
      select jsonb_agg(jsonb_build_object('kpiId',t.kpi_id,'start',t.period_start,'end',t.period_end,
        'revisions',(select jsonb_agg(jsonb_build_object('value',r.value,'direction',r.direction,
          'savedAt',r.saved_at,'actor','مدیر') order by r.revision)
          from nama_commercial.target_revisions r where r.target_id=t.id))
        order by t.kpi_id,t.period_start)
      from nama_commercial.kpi_targets t where t.organization_id=p_org
    ),'[]'::jsonb),
    'measurements',coalesce((
      select jsonb_agg(jsonb_build_object('kpiId',a.kpi_id,'date',a.period_end,'start',a.period_start,
        'revisions',coalesce((select jsonb_agg(jsonb_build_object('value',r.value,'note',coalesce(r.note,''),
          'savedAt',r.saved_at,'actor',case when r.actor is null then 'ثبت تاریخی' else 'مدیر' end) order by r.revision)
          from nama_commercial.actual_revisions r where r.measurement_id=a.id),
          jsonb_build_array(jsonb_build_object('value',a.actual_value,'note',coalesce(a.note,''),'savedAt',a.created_at,'actor','ثبت تاریخی'))))
        order by a.kpi_id,a.period_end,a.period_start)
      from public.kpi_measurements a where a.organization_id=p_org
    ),'[]'::jsonb)
  )
$$;

create function nama_commercial.snapshot(p_org uuid, p_role text)
returns jsonb language sql stable set search_path = '' as $$
  with flags as (
    select nama_commercial.available(p_org,'process') as processes,
      nama_commercial.available(p_org,'kpi') as kpis,
      nama_commercial.available(p_org,'documents') as docs,
      nama_commercial.available(p_org,'process.training') as training
  ), nodes as (
    -- A member needs read access to a process and all its ancestors.
    with recursive visible as (
      select n.* from public.process_nodes n,flags
        where flags.processes and n.organization_id=p_org and n.parent_id is null
          and (p_role='ADMIN' or n.visibility='ORGANIZATION')
      union
      select n.* from public.process_nodes n join visible parent on parent.id=n.parent_id
        where n.organization_id=p_org and (p_role='ADMIN' or n.visibility='ORGANIZATION')
    )
    select * from visible
  )
  select jsonb_build_object(
    'organization',(select jsonb_build_object('id',id,'name',name,'display_name',display_name,
      'primary_color',primary_color,'logo_data_url',logo_data_url) from public.organizations where id=p_org),
    'units',coalesce((select jsonb_agg(to_jsonb(o)) from public.org_units o where organization_id=p_org),'[]'),
    'positions',coalesce((select jsonb_agg(to_jsonb(o)) from public.positions o where organization_id=p_org),'[]'),
    'persons',coalesce((select jsonb_agg(jsonb_build_object('id',id,'display_name',display_name,'email',email,'phone',phone,
      'extension',to_jsonb(o)->'extension','avatar_data_url',avatar_data_url)) from public.persons o where organization_id=p_org),'[]'),
    'assignments',coalesce((select jsonb_agg(to_jsonb(o)) from public.assignments o where organization_id=p_org),'[]'),
    'nodes',coalesce((select jsonb_agg(to_jsonb(o)) from nodes o),'[]'),
    'profiles',coalesce((select jsonb_agg(to_jsonb(o)) from public.process_profiles o join nodes n on n.id=o.process_id where o.organization_id=p_org),'[]'),
    'relations',coalesce((select jsonb_agg(to_jsonb(o)) from public.process_relations o
      join nodes a on a.id=o.source_process_id join nodes b on b.id=o.target_process_id where o.organization_id=p_org),'[]'),
    'documents',coalesce((select jsonb_agg(jsonb_build_object('id',o.id,'title',o.title,'doc_type',o.doc_type,'process_id',o.process_id))
      from public.documents o join nodes n on n.id=o.process_id where flags.docs and o.organization_id=p_org),'[]'),
    'references',coalesce((select jsonb_agg(to_jsonb(o)-'url') from public.bpms_references o
      join nodes n on n.id=o.process_id where flags.training and o.organization_id=p_org),'[]'),
    'kpis',coalesce((select jsonb_agg(jsonb_build_object('id',id,'updated_at',updated_at,'archived_at',archived_at,'code',code,'name',name,
      'description',description,'formula_text',formula_text,'unit',unit,'frequency',frequency,'preferred_direction',preferred_direction,
      'target_value',target_value,'data_source',data_source,'readiness_status',readiness_status))
      from public.kpis where flags.kpis and organization_id=p_org),'[]'),
    'kpiOrgLinks',coalesce((select jsonb_agg(to_jsonb(o)) from public.kpi_org_links o where flags.kpis and organization_id=p_org),'[]'),
    'links',coalesce((select jsonb_agg(to_jsonb(o)) from public.process_kpis o join nodes n on n.id=o.process_id
      where flags.kpis and o.organization_id=p_org),'[]'),
    'requirements',coalesce((select jsonb_agg(to_jsonb(o)) from public.kpi_data_requirements o where flags.kpis and organization_id=p_org),'[]'),
    'kpiMonitoring',case when flags.kpis then nama_commercial.monitoring(p_org) end
  ) from flags
$$;

create function nama_commercial.project_okr(p_org uuid, p_portfolio jsonb)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'cycles',p_portfolio->'cycles','pillars',coalesce(p_portfolio->'pillars','[]'),
    'checkins',p_portfolio->'checkins',
    'objectives',coalesce((select jsonb_agg(goal-'processIds' order by ordinal)
      from jsonb_array_elements(p_portfolio->'objectives') with ordinality as rows(goal,ordinal)),'[]'),
    'keyResults',coalesce((select jsonb_agg(
      case when nama_commercial.available(p_org,'kpi') and exists (
        select from public.kpis k where k.organization_id=p_org and k.id::text=result->>'kpiId')
      then result else result || '{"kpiId":null}'::jsonb end order by ordinal)
      from jsonb_array_elements(p_portfolio->'keyResults') with ordinality as rows(result,ordinal)),'[]')
  ) where p_portfolio is not null
$$;

create function public.nama_commercial_snapshot()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  identity record;
  deployment nama_commercial.deployment%rowtype;
  payload jsonb;
  portfolio jsonb;
begin
  select * into identity from nama_commercial.member();
  if not found then raise exception 'Membership required' using errcode = '42501'; end if;
  select * into deployment from nama_commercial.deployment where organization_id=identity.org;
  payload := nama_commercial.snapshot(identity.org,identity.role);
  -- Legacy demo OKR is a singleton with no resource-level commercial ACL.
  -- Allow it only to an authorized commercial administrator after entitlement.
  if identity.role='ADMIN' and nama_commercial.available(identity.org,'okr') and to_regclass('public.nama_demo_okr') is not null
  then
    execute 'select jsonb_build_object(''portfolio'',nama_commercial.project_okr($1,portfolio),
      ''initial'',nama_commercial.project_okr($1,initial_portfolio)) from public.nama_demo_okr where id=1'
      into portfolio using identity.org;
  end if;
  perform set_config('response.headers','[{"Cache-Control":"no-store, private"}]',true);
  return payload || jsonb_build_object('user',jsonb_build_object('role',identity.role,
    'email',identity.email,'name',identity.email),'moduleAvailability',deployment.modules,
    'policyGeneration',deployment.generation::text,'okr',portfolio);
end $$;

revoke all on all functions in schema nama_commercial from public, anon, authenticated;
revoke all on function public.nama_commercial_snapshot(),
  public.nama_commercial_record_kpi(uuid,text,date,date,numeric,integer,text,text),
  public.nama_commercial_save_kpi(jsonb,uuid,timestamptz) from public,anon,authenticated;
grant execute on function public.nama_commercial_snapshot(),
  public.nama_commercial_record_kpi(uuid,text,date,date,numeric,integer,text,text),
  public.nama_commercial_save_kpi(jsonb,uuid,timestamptz) to authenticated;
commit;
