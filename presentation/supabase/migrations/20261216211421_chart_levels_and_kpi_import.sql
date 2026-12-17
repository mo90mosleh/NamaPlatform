-- The authenticated snapshot is the source of organization and position identity.
create table nama_demo_private.chart_config (
  org text primary key, revision integer not null check (revision>0), updated_by uuid not null
);
create table nama_demo_private.chart_levels (
  org text references nama_demo_private.chart_config(org),
  id uuid not null, title text not null check(length(btrim(title)) between 1 and 80),
  display_order integer not null check(display_order>=0),
  primary key(org,id), unique(org,display_order) deferrable initially deferred,
  unique(org,title) deferrable initially deferred
);
create table nama_demo_private.chart_bindings (
  org text, position_id text, level_id uuid not null,
  primary key(org,position_id),
  foreign key(org,level_id) references nama_demo_private.chart_levels(org,id)
);
create index chart_level_members on nama_demo_private.chart_bindings(org,level_id);
alter table nama_demo_private.chart_config enable row level security;
alter table nama_demo_private.chart_levels enable row level security;
alter table nama_demo_private.chart_bindings enable row level security;
revoke all on nama_demo_private.chart_config,nama_demo_private.chart_levels,nama_demo_private.chart_bindings
  from public,anon,authenticated;

create function nama_demo_private.chart_settings(p_change jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare doc jsonb; tenant text; rev integer;
begin
  if auth.uid() is null or not nama_demo_private.live_session() then
    raise exception 'Session required' using errcode='42501';
  end if;
  doc := nama_demo_private.authenticated_snapshot();
  tenant := doc#>>'{organization,id}';
  if tenant is null then raise exception 'Missing organization' using errcode='42501'; end if;
  if p_change is not null then
    if nama_demo_private.is_admin() is not true or tenant is distinct from p_change->>'organization' then
      raise exception 'Manager required' using errcode='42501';
    end if;
    if jsonb_typeof(p_change->'levels') is distinct from 'array' or
       jsonb_typeof(p_change->'bindings') is distinct from 'object' then
      raise exception 'Invalid chart settings' using errcode='22023';
    end if;
    perform pg_advisory_xact_lock(hashtextextended('chart-levels:'||tenant,0));
    select revision into rev from nama_demo_private.chart_config where org=tenant;
    if coalesce(rev,0) is distinct from (p_change->>'revision')::int then
      raise exception 'Stale chart' using errcode='40001';
    end if;
    if exists(select from jsonb_object_keys(p_change->'bindings') k
        where not exists(select from jsonb_array_elements(doc->'positions') p where p->>'id'=k)) then
      raise exception 'Unknown position' using errcode='22023';
    end if;
    insert into nama_demo_private.chart_config values(tenant,coalesce(rev,0)+1,auth.uid())
      on conflict(org) do update set revision=excluded.revision,updated_by=excluded.updated_by;
    insert into nama_demo_private.chart_levels
      select tenant,(item->>'id')::uuid,btrim(item->>'title'),idx-1
        from jsonb_array_elements(p_change->'levels') with ordinality as x(item,idx)
      on conflict(org,id) do update set title=excluded.title,display_order=excluded.display_order;
    -- The submitted map is a complete, revision-checked replacement of the display bindings.
    delete from nama_demo_private.chart_bindings where org=tenant and not (p_change->'bindings' ? position_id);
    insert into nama_demo_private.chart_bindings
      select tenant,key,value::uuid from jsonb_each_text(p_change->'bindings')
      on conflict(org,position_id) do update set level_id=excluded.level_id;
    delete from nama_demo_private.chart_levels l where org=tenant and not exists
      (select from jsonb_array_elements(p_change->'levels') x where (x->>'id')::uuid=l.id);
    if exists(
      with recursive seats as (
        select p->>'id' id,p->>'reports_to_position_id' parent,l.display_order rank
        from jsonb_array_elements(doc->'positions') p
        left join nama_demo_private.chart_bindings b on b.org=tenant and b.position_id=p->>'id'
        left join nama_demo_private.chart_levels l on l.org=tenant and l.id=b.level_id
      ), ancestors as (
        select parent,rank,array[id] path,false invalid from seats
        union all
        select s.parent,a.rank,path||s.id,s.id=any(path) or coalesce(s.rank>a.rank,false)
        from ancestors a join seats s on a.parent=s.id where not invalid
      ) select from ancestors where invalid
    ) then raise exception 'Invalid ranking' using errcode='22023'; end if;
  end if;
  return jsonb_build_object('organization',tenant,
    'revision',coalesce((select revision from nama_demo_private.chart_config where org=tenant),0),
    'levels',coalesce((select jsonb_agg(jsonb_build_object('id',id,'title',title) order by display_order)
      from nama_demo_private.chart_levels where org=tenant),'[]'),
    'bindings',coalesce((select jsonb_object_agg(position_id,level_id) from nama_demo_private.chart_bindings
      where org=tenant and exists(select from jsonb_array_elements(doc->'positions') p where p->>'id'=position_id)),'{}'));
end $$;
create function public.nama_demo_chart_settings(p_change jsonb default null) returns jsonb
language sql security invoker set search_path='' as $$select nama_demo_private.chart_settings(p_change)$$;

-- Keep the legacy insert-only RPC unchanged. Resolve subjects once per workbook.
create function nama_demo_private.import_actuals(p_org text,p_rows jsonb) returns integer
language plpgsql security definer set search_path='' as $$
declare amount int;
begin
  if auth.uid() is null or nama_demo_private.is_admin() is not true or not nama_demo_private.live_session()
    or p_org is null or p_org is distinct from nama_demo_private.authenticated_snapshot()#>>'{organization,id}' then
    raise exception 'Manager required' using errcode='42501';
  end if;
  if p_rows is null or jsonb_typeof(p_rows)<>'array' or jsonb_array_length(p_rows) not between 1 and 5000 then
    raise exception 'Invalid workbook' using errcode='22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('nama-demo-kpi-v110:'||p_org,0));
  with subjects as materialized (select * from nama_demo_private.kpi_subjects_v110()),
  batch as materialized (
    select x.*,b.period_end,count(*) over(partition by x.subject_id,x.date) copies
    from jsonb_to_recordset(p_rows) x(kpi_id text,subject_id text,date date,value numeric,expected int,frequency text)
    join subjects s using(kpi_id,subject_id,frequency)
    cross join lateral nama_demo_private.demo_kpi_period_v110(x.date,s.frequency) b
    where s.organization_id=p_org and x.date=b.period_start and x.date<=(statement_timestamp() at time zone 'Asia/Tehran')::date
      and abs(x.value)<=1e100 and x.expected between 0 and 2147483646
  )
  insert into nama_demo_private.kpi_readings_v110(organization_id,kpi_id,subject_id,kind,period_start,
    period_end,revision,value,note,saved_by)
    select p_org,kpi_id,subject_id,'ACTUAL',date,period_end,expected+1,value,'ورود گروهی از اکسل',auth.uid()
    from batch b where copies=1 and expected=(
      select coalesce(max(case when r.period_start=b.date and r.period_end=b.period_end then r.revision else 2147483647 end),0)
      from nama_demo_private.kpi_readings_v110 r
      where r.organization_id=p_org and r.kpi_id=b.kpi_id and r.subject_id=b.subject_id and r.kind='ACTUAL'
        and r.period_start<=b.period_end and r.period_end>=b.date);
  get diagnostics amount=row_count;
  if amount<>jsonb_array_length(p_rows) then
    raise exception 'Invalid or stale workbook' using errcode='40001';
  end if;
  return amount;
end $$;
create function public.nama_demo_import_actuals(p_org text,p_rows jsonb) returns integer
language sql security invoker set search_path='' as $$select nama_demo_private.import_actuals(p_org,p_rows)$$;
revoke all on function nama_demo_private.chart_settings(jsonb),public.nama_demo_chart_settings(jsonb),
  nama_demo_private.import_actuals(text,jsonb),public.nama_demo_import_actuals(text,jsonb) from public,anon,authenticated;
grant execute on function nama_demo_private.chart_settings(jsonb),public.nama_demo_chart_settings(jsonb),
  nama_demo_private.import_actuals(text,jsonb),public.nama_demo_import_actuals(text,jsonb) to authenticated;
