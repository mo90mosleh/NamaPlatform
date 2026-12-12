begin;
create function nama_commercial.namasaz_ready(p_org uuid,p_role text,p_module text)
returns boolean language sql stable set search_path='' as $$
  select p_role='ADMIN' and p_module in ('org_chart','kpi') and
    nama_commercial.available(p_org,p_module) and nama_commercial.available(p_org,'admin.namasaz')
    and nama_commercial.available(p_org,'admin.namasaz.'||p_module)
    and nama_commercial.ready(p_org,'admin.namasaz.'||p_module)
$$;

create or replace function nama_commercial.runtime(p_org uuid,p_actor uuid,p_role text)
returns jsonb language sql stable set search_path='' as $$
  select jsonb_build_object(
    'assistant.namayar',nama_commercial.ready(p_org,'assistant.namayar'),
    'admin.namasaz',chart or kpi,'admin.namasaz.org_chart',chart,'admin.namasaz.kpi',kpi)
  from (select nama_commercial.namasaz_ready(p_org,p_role,'org_chart') chart,
    nama_commercial.namasaz_ready(p_org,p_role,'kpi') kpi) flags
$$;

create function public.nama_commercial_namasaz(
  p_action text,p_values jsonb,p_generation text,p_id uuid default null,p_expected jsonb default null
) returns uuid language plpgsql security definer set search_path='' as $$
declare scope uuid := nama_commercial.account_admin();
declare module text;
declare result uuid;
declare unit uuid;
declare parent uuid;
declare label text;
declare existing jsonb;
begin
  module := case
    when p_action in ('department-create','position-create','position-edit') then 'org_chart'
    when p_action in ('kpi-create','kpi-edit') then 'kpi' end;
  if module is null or not nama_commercial.namasaz_ready(scope,'ADMIN',module)
  then raise exception 'Operation unavailable' using errcode='42501'; end if;
  if p_generation is distinct from (select generation::text from nama_commercial.deployment where organization_id=scope)
  then raise exception 'Configuration changed' using errcode='PT409'; end if;
  if jsonb_typeof(p_values) is distinct from 'object' or length(p_values::text)>16000
  then raise exception 'Invalid content' using errcode='22023'; end if;

  if module='kpi' then
    if (p_action='kpi-create') is distinct from (p_id is null)
    then raise exception 'Invalid KPI operation' using errcode='22023'; end if;
    return public.nama_commercial_save_kpi(p_values,p_id,(p_expected #>> '{}')::timestamptz);
  end if;
  if p_action='department-create' then
    label := btrim(p_values->>'name');
    parent := nullif(p_values->>'parent_id','')::uuid;
    if coalesce(length(label),0) not between 1 and 150 or length(coalesce(p_values->>'code',''))>50
      or (parent is not null and not exists(select from public.org_units where organization_id=scope and id=parent))
    then raise exception 'Invalid department' using errcode='22023'; end if;
    insert into public.org_units(organization_id,name,code,parent_id,sort_order)
    values(scope,label,nullif(btrim(p_values->>'code'),''),parent,
      1+coalesce((select max(sort_order) from public.org_units where organization_id=scope),0))
    returning id into result;
    return result;
  end if;

  label := btrim(p_values->>'title');
  unit := nullif(p_values->>'org_unit_id','')::uuid;
  parent := nullif(p_values->>'reports_to_position_id','')::uuid;
  if coalesce(length(label),0) not between 1 and 150
    or not exists(select from public.org_units where organization_id=scope and id=unit)
    or (parent is not null and not exists(select from public.positions where organization_id=scope and id=parent))
  then raise exception 'Invalid position' using errcode='22023'; end if;
  if p_action='position-create' then
    insert into public.positions(organization_id,title,org_unit_id,reports_to_position_id)
    values(scope,label,unit,parent) returning id into result;
    return result;
  end if;

  select jsonb_build_object('title',title,'org_unit_id',org_unit_id,'reports_to_position_id',reports_to_position_id)
    into existing from public.positions where organization_id=scope and id=p_id for update;
  if not found then raise exception 'Position unavailable' using errcode='42501'; end if;
  if existing is distinct from p_expected then raise exception 'Position revision conflict' using errcode='PT409'; end if;
  if exists(with recursive ancestors(id,manager) as (
      select id,reports_to_position_id from public.positions where organization_id=scope and id=parent
      union select p.id,p.reports_to_position_id from public.positions p join ancestors a on p.id=a.manager
      where p.organization_id=scope
    ) select from ancestors where id=p_id)
  then raise exception 'Reporting cycle' using errcode='22023'; end if;
  update public.positions set title=label,org_unit_id=unit,reports_to_position_id=parent
  where organization_id=scope and id=p_id;
  return p_id;
end $$;

create function public.nama_commercial_save_organization(p_name text,p_display_name text,p_color text)
returns void language plpgsql security definer set search_path='' as $$
declare scope uuid := nama_commercial.account_admin();
begin
  if coalesce(length(btrim(p_name)),0) not between 1 and 150 or coalesce(length(btrim(p_display_name)),0) not between 1 and 150
    or not coalesce(p_color ~ '^#[a-fA-F0-9]{6}$',false)
  then raise exception 'Invalid organization identity' using errcode='22023'; end if;
  update public.organizations set name=btrim(p_name),display_name=btrim(p_display_name),primary_color=p_color where id=scope;
end $$;

revoke all on all functions in schema nama_commercial from public,anon,authenticated;
grant execute on function public.nama_commercial_namasaz(text,jsonb,text,uuid,jsonb),
  public.nama_commercial_save_organization(text,text,text) to authenticated;
commit;
