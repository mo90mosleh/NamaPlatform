begin;
alter table nama_commercial.deployment add column readiness jsonb not null default '{}'
  check(jsonb_typeof(readiness)='object');

create function nama_commercial.ready(p_org uuid,p_capability text)
returns boolean language sql stable set search_path='' as $$
  select exists(select from nama_commercial.deployment where organization_id=p_org and readiness->p_capability='true'::jsonb)
$$;

create function nama_commercial.runtime(p_org uuid,p_actor uuid,p_role text)
returns jsonb language sql stable set search_path='' as $$
  select jsonb_build_object('assistant.namayar',nama_commercial.ready(p_org,'assistant.namayar'))
$$;

alter function public.nama_commercial_snapshot() rename to scoped_account_snapshot;
alter function public.scoped_account_snapshot() set schema nama_commercial;
revoke all on function nama_commercial.scoped_account_snapshot() from public,anon,authenticated;

create function public.nama_commercial_snapshot()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare identity record;
begin
  select * into identity from nama_commercial.member();
  if not found then raise exception 'Membership required' using errcode='42501'; end if;
  return nama_commercial.scoped_account_snapshot() || jsonb_build_object('readiness',
    nama_commercial.runtime(identity.org,identity.actor,identity.role));
end $$;

-- The question and past turns stay in the browser. The service has a fixed
-- vocabulary of read-only domains and accepts no identity, SQL or endpoint.
create function public.nama_commercial_assistant(p_domain text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare identity record;
declare snapshot jsonb;
declare modules jsonb;
declare person uuid;
declare position_ids uuid[];
declare unit_ids uuid[];
declare allowed_kpi_ids text[];
begin
  select * into identity from nama_commercial.member();
  if not found or not nama_commercial.available(identity.org,'assistant.namayar')
    or not nama_commercial.ready(identity.org,'assistant.namayar')
  then raise exception 'Assistant unavailable' using errcode='42501'; end if;
  snapshot := nama_commercial.scoped_account_snapshot();
  modules := snapshot->'moduleAvailability';
  person := (snapshot->'user'->>'personId')::uuid;
  select array(select position_id from public.assignments where organization_id=identity.org and person_id=person) into position_ids;
  select array(select org_unit_id from public.positions where organization_id=identity.org and id=any(position_ids)) into unit_ids;
  if p_domain='help' then
    return jsonb_build_object('chart',coalesce(modules->'org_chart','false'),'kpi',coalesce(modules->'kpi','false'),
      'tour',coalesce(modules->'core.tours','false'));
  end if;
  if p_domain='chart' and modules->'org_chart'='true'::jsonb then
    return jsonb_build_object('units',snapshot->'units','positions',snapshot->'positions',
      'persons',coalesce((select jsonb_agg(jsonb_build_object('id',p->'id','display_name',p->'display_name'))
        from jsonb_array_elements(snapshot->'persons') p),'[]'),
      'assignments',snapshot->'assignments');
  end if;
  if p_domain='personal' and person is not null then
    snapshot := snapshot || jsonb_build_object(
      'units',coalesce((select jsonb_agg(u) from jsonb_array_elements(snapshot->'units') u where (u->>'id')::uuid=any(unit_ids)),'[]'),
      'positions',coalesce((select jsonb_agg(p) from jsonb_array_elements(snapshot->'positions') p where (p->>'id')::uuid=any(position_ids)),'[]'));
  elsif p_domain='personal' then
    return '{"unlinked":true}';
  end if;
  if p_domain='kpi' and modules->'kpi'='true'::jsonb or p_domain='personal' then
    select array(select k->>'id' from jsonb_array_elements(snapshot->'kpis') k where p_domain='kpi' or exists(
      select from jsonb_array_elements(snapshot->'kpiOrgLinks') l where l->>'kpi_id'=k->>'id'
        and (l->>'position_id')::uuid=any(position_ids))) into allowed_kpi_ids;
    return jsonb_build_object('units',snapshot->'units','positions',snapshot->'positions','name',snapshot->'user'->'name',
      'kpis',coalesce((select jsonb_agg(k) from jsonb_array_elements(snapshot->'kpis') k where k->>'id'=any(allowed_kpi_ids)),'[]'),
      'links',coalesce((select jsonb_agg(l) from jsonb_array_elements(snapshot->'kpiOrgLinks') l where l->>'kpi_id'=any(allowed_kpi_ids)),'[]'),
      'targets',coalesce((select jsonb_agg(t) from jsonb_array_elements(coalesce(snapshot->'kpiMonitoring'->'targets','[]')) t where t->>'kpiId'=any(allowed_kpi_ids)),'[]'),
      'actuals',coalesce((select jsonb_agg((a-'revisions')||jsonb_build_object('value',a->'revisions'->-1->'value'))
        from jsonb_array_elements(coalesce(snapshot->'kpiMonitoring'->'measurements','[]')) a where a->>'kpiId'=any(allowed_kpi_ids)),'[]'));
  end if;
  raise exception 'Assistant domain unavailable' using errcode='42501';
end $$;

revoke all on all functions in schema nama_commercial from public,anon,authenticated;
grant execute on function public.nama_commercial_snapshot(),public.nama_commercial_assistant(text) to authenticated;
commit;
